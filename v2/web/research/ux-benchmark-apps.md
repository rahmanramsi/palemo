# Riset: benchmark UI/UX aplikasi manajemen kerja dan dokumen untuk Palemo v2

Status: riset, belum keputusan. Dibuat: 2026-12-15.

Dokumen ini membandingkan rencana UI/UX Palemo v2 (`v2/web/PLAN.md`, `v2/web/UX-GUIDELINES.md`) dengan
praktik di aplikasi yang banyak dipakai. Ada sepuluh topik, mulai dari penanggung jawab task sampai
letak pengaturan tema. Tiap topik berisi tiga bagian:

- **Temuan**: apa yang dilakukan aplikasi lain, dengan sumber.
- **Rekomendasi untuk Palemo**.
- **Kesesuaian dengan rencana**: setuju, bertentangan, atau perlu penyesuaian.

Dokumen ditutup dengan daftar perubahan berprioritas dan daftar sumber.

Aplikasi yang dibandingkan:

- **Aplikasi kerja**: Asana, Jira (termasuk Jira Service Management), Linear, ClickUp, monday.com,
  Trello, dan Microsoft Planner.
- **Aplikasi dokumen**: Notion, Google Docs/Drive, dan Confluence.
- **Aplikasi OKR/KPI**: Lattice, 15Five, Perdoo, Weekdone, dan Microsoft Viva Goals.
- **Design system**: Atlassian, GitHub Primer, Material, Fluent, Carbon, dan GOV.UK.

## Cara verifikasi dan label

Semua sumber **diakses 2026-12-15**. Riset memakai sumber primer saja: help center, dokumentasi,
halaman produk, design system, blog resmi vendor, repositori kode milik vendor, dan regulasi resmi.
Tidak ada artikel pihak ketiga yang dipakai.

Label bukti:

- **[resmi]**: halaman vendor yang dibaca langsung.
- **[cuplikan]**: teks halaman vendor yang hanya terbaca lewat cuplikan mesin pencari. Ini terjadi
  karena halaman dirender dengan JavaScript atau menolak akses (403). Berlaku untuk sebagian artikel
  help Asana, ClickUp, monday.com, SAP, dan Salesforce. Buktinya lebih lemah; buka di browser sebelum
  dijadikan dasar keputusan.
- **[inferensi]**: kesimpulan penulis, bukan pernyataan sumber.
- **tidak terkonfirmasi**: tidak ada halaman primer yang memastikannya. Hal ini tidak boleh dianggap
  fakta.

## Ringkasan

| # | Topik | Rencana Palemo | Kesesuaian |
|---|---|---|---|
| 1 | Penanggung jawab | Multi-PIC di task, KPI, dan project | **Perlu penyesuaian**: tetapkan satu PIC utama, minimal untuk KPI |
| 2 | Review dan approval | Rantai reviewer otomatis + reviewer per task; PIC tidak mereview task sendiri | Setuju; tampilkan reviewer sebelum diajukan |
| 3 | Kanban | Drag divalidasi backend; Review lewat dialog ajukan; Selesai hanya lewat persetujuan | Setuju; wajib ada alternatif tanpa drag |
| 4 | Pekerjaan saya | Hari ini / terlambat / minggu ini + filter selesai | Setuju; pertimbangkan grup "Nanti" dan "Tanpa tenggat" |
| 5 | Dokumen (Wordcraft) | Satu klik, layar penuh, autosave, draf privat, versi per sesi + versi bernama, aksi di menu ⋯ | Setuju, kecuali **Bagikan** yang lazimnya tombol terlihat |
| 6 | Halaman detail | Aktivitas di sheet samping; Salin ID di menu Lainnya | **Perlu penyesuaian**: aktivitas lazimnya inline di bawah konten |
| 7 | Waktu | Relatif di bawah 7 hari, lalu tanggal absolut | Setuju (sama dengan Atlassian) |
| 8 | Teks panjang | "Selengkapnya" / "Lebih sedikit" | **Perlu penyesuaian**: pasangan label tidak simetris; padanan Google: "Tampilkan lebih banyak" / "Tampilkan lebih sedikit" |
| 9 | Istilah KPI | Target, realisasi, capaian, bobot; status "Sesuai jalur" | Setuju untuk istilah angka; pertimbangkan "Sesuai rencana" |
| 10 | Tema | Menu akun + Pengaturan saya | Setuju; ada kontradiksi internal di UX-GUIDELINES |

## 1. Banyak penanggung jawab vs satu pemilik + kolaborator

### Temuan

| Aplikasi | Model | Bukti |
|---|---|---|
| Asana | Satu assignee per task; orang lain menjadi follower; kerja bersama dipecah menjadi subtask | [resmi] |
| Linear | Satu assignee; orang lain menjadi subscriber | [resmi] |
| Jira | Satu Assignee + watcher; beberapa orang dicatat lewat custom field People | Field People [resmi]; Assignee satu orang [cuplikan] |
| ClickUp | Satu assignee secara default; beberapa assignee lewat ClickApp yang dinyalakan admin | [resmi] |
| monday.com | Kolom People berisi banyak orang; bisa dibatasi 1, 2, 3, atau tak terbatas | [resmi] |
| Microsoft Planner | Sampai 11 orang per task; task selesai untuk semua bila satu orang menandainya | [resmi] |
| Trello | Member kartu, otomatis menjadi watcher | [resmi] |

- **Asana**: satu assignee adalah pilihan sengaja. "Having only one assignee per task ensures that
  there's never a sense of" ketidakjelasan tanggung jawab. Untuk kerja bersama, Asana menyarankan
  orang lain menjadi follower ("Simply add them as followers by @ mentioning them") dan kerja dipecah
  menjadi subtask, sementara satu orang tetap bertanggung jawab atas keseluruhannya
  ([Asana: why one assignee](https://asana.com/resources/why-one-assignee)).
- **Linear**: "Issues in Linear are assigned to a single person at a time, giving teams clear
  ownership and responsibility" ([Linear: Assigning issues](https://linear.app/docs/assigning-issues)).
  Orang yang dibuat, ditugaskan, atau di-@mention otomatis menjadi subscriber
  ([Linear: Notifications](https://linear.app/docs/notifications)).
- **Jira**: field People di space team-managed "By default … allows you to insert multiple names", dan
  Jira tidak mengirim notifikasi untuk field ini
  ([Jira: custom fields team-managed](https://support.atlassian.com/jira-software-cloud/docs/available-custom-fields-for-team-managed-projects/)).
  - Assignee sebagai "single-user picker field" hanya terlihat di cuplikan
    ([Atlassian KB](https://support.atlassian.com/jira/kb/automate-ticket-assignment-to-groups-in-jira-cloud/)).
  - Watcher: [Jira: watch, share, comment](https://support.atlassian.com/jira-software-cloud/docs/watch-share-and-comment-on-a-work-item/).
- **ClickUp**: "If the Multiple Assignees ClickApp is turned off, only one person or Team can be
  assigned to a task at a time." ClickApp ini hanya bisa dinyalakan admin
  ([ClickUp: Multiple Assignees](https://help.clickup.com/hc/en-us/articles/6309029762583-Multiple-Assignees)).
  - Follower "aren't necessarily responsible for completing task items"
    ([ClickUp: followers](https://help.clickup.com/hc/en-us/articles/6309004688663-Add-and-remove-task-followers)).
- **monday.com**: kolom People bisa "restrict ownership to 1, 2, or 3 team members, or make it
  unlimited" ([monday: People column](https://support.monday.com/hc/en-us/articles/360002281539-The-People-Column)).
  Tampilan "+N" di sel: tidak terkonfirmasi.
- **Microsoft Planner**: "you can assign it to up to 11 people." Selain itu: "When any team member
  marks the task complete, it's marked complete for all team members"
  ([Planner: assign people](https://support.microsoft.com/en-us/planner/assign-people-to-tasks)).
- **Trello**: member kartu otomatis menjadi watcher
  ([Trello: adding a member](https://support.atlassian.com/trello/docs/adding-a-member-to-a-card/)).
- **Avatar stack di design system**:
  - Atlassian membatasi tumpukan sampai lima avatar: "For groups larger than six, five avatars are
    displayed", ditambah avatar "+N" yang daftar namanya muncul saat diarahkan
    ([Atlassian Avatar group](https://atlassian.design/components/avatar-group/usage)).
  - Fluent 2: "If there are more than five people … the fifth avatar slot can show an overflow
    avatar". Overflow bisa membuka popup daftar orang
    ([Fluent 2 AvatarGroup](https://fluent2.microsoft.design/components/web/react/core/avatargroup/usage)).

Polanya: alat kerja yang menekankan akuntabilitas (Asana, Linear, Jira) memakai satu penanggung jawab
ditambah pengikut. Alat yang fleksibel (ClickUp, monday, Planner) mengizinkan banyak orang, tetapi
ClickUp menjadikannya opsi admin dan monday menyediakan batas. Untuk KPI, Peraturan Menteri BUMN
PER-11/MBU/11/2020 meminta lembar KPI mencantumkan "Unit Pemilik KPI" dan "Unit Pengelola KPI": dua
peran berbeda, bukan beberapa pemilik setara
([PER-11/MBU/11/2020](https://peraturan.bpk.go.id/Download/174869/PER-11-MBU-11-2020.pdf)).

### Rekomendasi untuk Palemo

- **Task**: multi-PIC boleh dipertahankan, karena Planner, monday, dan ClickUp membuktikannya umum.
  Tambahkan satu **PIC utama** yang tampil pertama di avatar stack, menerima tanggung jawab akhir,
  dan menjadi default pengaju review [inferensi, dari alasan Asana dan Linear].
  - Tentukan aturan penyelesaian secara eksplisit. Planner menandai selesai untuk semua bila satu orang
    menyelesaikannya. Padanannya di Palemo: satu pengajuan review berlaku untuk seluruh task.
  - PIC yang tidak memegang task utama cukup tampil sebagai PIC lain, tanpa notifikasi berlebih.
- **KPI**: sebaiknya **satu PIC** per KPI, sejalan dengan "Unit Pemilik KPI" di regulasi BUMN dan model
  satu pemilik di Asana Goals dan Perdoo. Bila perlu kontributor, catat sebagai anggota objective, bukan
  PIC kedua [inferensi].
- **Project**: multi-PIC wajar, karena project lebih mirip tim. Tetap tampilkan satu "Pemimpin project"
  bila organisasi membutuhkannya [inferensi].
- **Avatar stack**: tampilkan paling banyak 4–5 avatar, lalu "+N" yang membuka daftar nama dan bisa
  dibuka dengan tap dan keyboard, bukan hanya hover (Atlassian, Fluent).

### Kesesuaian dengan rencana

- **Perlu penyesuaian.** Multi-PIC setara di task, KPI, dan project bertentangan dengan model satu
  pemilik yang dipakai Asana, Linear, dan Jira. Multi-PIC juga tidak punya padanan di format KPI BUMN.
- Multi-PIC di task dan project tetap sesuai dengan Planner, monday, dan ClickUp.
- Konflik paling kuat ada di **KPI**.

## 2. Alur reviewer dan approval pada task

### Temuan

| Aplikasi | Siapa menentukan approver | Keputusan | Mencegah persetujuan diri sendiri |
|---|---|---|---|
| Asana | Pembuat task approval menugaskannya ke approver | Approve / Request changes / Reject | Tidak; "anyone can complete an Approval not just the Assignee" |
| Jira / JSM | Admin workflow: field sumber approver + jumlah approver | Approve / Decline | Ya, bila dikonfigurasi ("Exclude approvers from") |
| Microsoft Planner / Teams Approvals | Pekerja memilih approver; di Teams pengaju memilih approver dan urutan | Approve / Reject; berurutan atau paralel | Tidak ditemukan |
| ClickUp | Tidak ada fitur approval task bawaan; pola resmi memakai status + automation | Lewat status | Tidak ditemukan |
| monday.com | Blok workflow "Human in the loop" | Tombol kustom | Tidak ditemukan |

- **Asana**: API memiliki `approval_status` dengan nilai `pending`, `approved`, `rejected`, dan
  `changes_requested` ([Asana API: tasks](https://developers.asana.com/reference/tasks)).
  - Pengumuman resmi di forum Asana: "anyone can complete an Approval not just the Assignee"
    ([Asana forum: meet Approvals](https://forum.asana.com/t/a-new-type-of-task-is-available-in-asana-meet-approvals/72774)).
  - "Mark as approval" dan warna ikon hijau, oranye, dan merah: [cuplikan]
    ([Asana: approvals](https://help.asana.com/s/article/approvals)).
- **Jira Service Management**: langkah approval dipasang pada status dan "is only available if the
  workflow status has at least two transitions: one for Approve, and one for Decline". Admin menetapkan
  "Number of approvers" dan "Approver source"
  ([JSM: add an approval](https://support.atlassian.com/jira-service-management-cloud/docs/add-an-approval-to-a-workflow/)).
  - Pemisahan tugas: "Any users that appear in the fields you select here will not be able to approve
    work items." Sama URL.
  - Jira Software memakai konsep yang sama: "Who needs to approve the work item, and who can't approve
    it" ([Jira: approval steps](https://support.atlassian.com/jira-software-cloud/docs/set-up-approval-steps/)).
  - Kondisi workflow mencakup "Separation of Duties condition"
    ([Jira: advanced workflows](https://support.atlassian.com/jira-cloud-administration/docs/configure-advanced-issue-workflows/)).
- **Microsoft Planner** (task list di Teams) punya syarat "Required approval".
  - Pekerja "can choose a member of the team to request approval from. Typically, this is their
    manager". Task menampilkan siapa yang meminta dan kepada siapa.
  - Task "can't mark the task complete until the approval request reflects that it was approved".
  - [Teams: requirements for task completion](https://support.microsoft.com/en-gb/teams/shifts/set-requirements-for-task-completion-in-a-task-list).
- **Teams Approvals dan Power Automate**: pengaju "select the approvers, choose the approval order"
  ([Teams: create an approval](https://support.microsoft.com/en-us/teams/shifts/create-an-approval)).
  - "Sequential approval": "Each approver must respond before the request moves to the next approver"
    ([Power Automate approvals](https://learn.microsoft.com/en-us/power-automate/get-started-approvals)).
- **ClickUp**: pola resmi untuk review desain adalah status "Design review" ditambah "an Automation
  that tags the approver when the task status is updated"
  ([ClickUp: design reviews](https://help.clickup.com/hc/en-us/articles/6328033402007-Use-ClickUp-for-design-reviews)).
- **monday.com**: blok "Human in the loop" mengirim email atau pesan Teams dengan tombol kustom
  ([monday: Human in the loop](https://support.monday.com/hc/en-us/articles/40923130555922-Human-in-the-loop-workflow-block-get-approvals-by-email)).
  Approve, Request changes, dan Reject bawaan pada item: tidak terkonfirmasi.
- **Rantai otomatis**: tidak ada aplikasi yang diteliti yang menentukan approver otomatis dari hierarki
  organisasi (supervisor → manager → admin). Approver ditetapkan admin workflow (Jira) atau dipilih
  pengaju (Planner, Teams). Cara Jira memakai field user sebagai sumber approver paling mirip
  "reviewer project/objective" Palemo.

### Rekomendasi untuk Palemo

- Pertahankan tiga keputusan: setujui, minta revisi, dan tolak. Ini sama dengan status approval Asana.
- Pertahankan larangan PIC mereview task sendiri. Palemo lebih ketat daripada Asana dan setara dengan
  konfigurasi "Exclude approvers from" di Jira. Untuk organisasi dengan audit, larangan ini sebaiknya
  aktif secara default.
- **Tampilkan reviewer yang terpilih sebelum task diajukan**, di fakta task dan di dialog "Ajukan
  review", dengan asalnya: "dari project", "supervisor divisi", atau "ditetapkan untuk task ini".
  Planner menampilkan "who they requested approval from". Karena reviewer Palemo dipilih otomatis,
  pengguna tidak bisa menebaknya tanpa tampilan ini [inferensi].
- Override per task cukup satu field "Reviewer task ini" yang menggantikan rantai, bukan daftar
  berurutan. Persetujuan berurutan (Power Automate) belum diperlukan [inferensi].
- Bila rantai otomatis tidak menemukan reviewer selain PIC, tampilkan kondisi itu sebelum diajukan,
  bukan setelah gagal [inferensi].

### Kesesuaian dengan rencana

- **Setuju** untuk tiga keputusan, larangan mereview task sendiri, dan override per task.
- **Perlu penyesuaian kecil**: rantai otomatis tidak umum, jadi visibilitas reviewer sebelum pengajuan
  menjadi wajib.

## 3. Kanban

### Temuan

- **Kolom = status**:
  - Jira memetakan status ke kolom; "Unmapped statuses will hide work items"
    ([Jira: configure columns](https://support.atlassian.com/jira-software-cloud/docs/configure-columns/)).
  - Linear mengelompokkan board per status secara default ([Linear: Board layout](https://linear.app/docs/board-layout)).
  - ClickUp: "Columns represent your task Statuses by default"
    ([ClickUp: Kanban](https://help.clickup.com/hc/en-us/articles/40674788220311-Set-up-a-Kanban-board-for-task-tracking)).
  - monday membuat kartu dari kolom Status
    ([monday: Kanban View](https://support.monday.com/hc/en-us/articles/360000661379-The-Kanban-View)).
  - Planner bisa mengelompokkan board menurut bucket, progres, tenggat, prioritas, label, dan "Assigned to"
    ([Planner di Teams](https://support.microsoft.com/en-us/planner/teams/manage-your-team-s-plans-with-planner-in-teams)).
- **Aturan drag**:
  - Di Jira, drag adalah transisi workflow. Bila transisi butuh input, "If a dialog box opens for your
    workflow transition status, complete all mandatory fields"
    ([Jira: transition](https://support.atlassian.com/jira-software-cloud/docs/transition-an-issue/)).
  - Bila tidak ada transisi, Jira menolak: "Something isn't letting us move <Issue-Key> to <status>"
    ([Atlassian KB](https://support.atlassian.com/jira/kb/unable-to-drag-and-drop-issues-between-the-columns-on-the-board/)).
  - Kolom yang menjadi abu-abu saat drag: tidak terkonfirmasi.
  - Linear tidak mendokumentasikan pembatasan drag.
- **Persetujuan sebelum selesai**: Planner melarang task ditandai selesai sebelum approval disetujui
  (lihat topik 2).
- **Batas WIP**: Jira dan ClickUp hanya memberi tanda visual, tanpa memblokir.
  - Jira: "These values don't have any impact on the number of work items displayed"
    ([Jira: configure columns](https://support.atlassian.com/jira-software-cloud/docs/configure-columns/)).
  - ClickUp: "You can create, move, or update tasks even if it makes a particular column go over the
    limit" ([ClickUp: WIP limits](https://help.clickup.com/hc/en-us/articles/6304619369623-Work-in-Progress-Limits)).
  - Trello hanya punya Power-Up List Limits [cuplikan]
    ([Trello guide](https://trello.com/en-US/guide/integrate-apps)).
- **Swimlane**:
  - Jira: "Queries, Stories, Assignees, Epics, Spaces or No Swimlanes"
    ([Jira: swimlanes](https://support.atlassian.com/jira-software-cloud/docs/configure-swimlanes/)).
  - Linear: swimlane dan sub-grouping ([Linear: Display options](https://linear.app/docs/display-options)).
  - ClickUp: subgroup ([ClickUp: subgroups](https://help.clickup.com/hc/en-us/articles/8352728309271-Use-subgroups-in-Board-view)).
  - monday: "Divide by" (sumber monday di atas).
- **Isi kartu**:
  - Jira: "up to three additional fields"; default "work type, priority, assignee, and estimate"
    ([Jira: customize cards](https://support.atlassian.com/jira-software-cloud/docs/customize-cards/)).
  - Linear: properti yang tampil bisa dipilih; deskripsi tidak tampil di kartu (Linear Board layout).
  - Trello: label berwarna dan tanggal tampil di depan kartu
    ([Trello: labels](https://support.atlassian.com/trello/docs/adding-labels-to-cards/),
    [Trello: dates](https://support.atlassian.com/trello/docs/adding-dates-to-cards/)).
- **Ganti tampilan**:
  - Linear: list/board dengan Cmd/Ctrl B (Linear Board layout).
  - ClickUp: List dan Board ada di setiap lokasi
    ([ClickUp: views](https://help.clickup.com/hc/en-us/articles/6329880717719-Intro-to-views)).
  - Planner: Grid, Board, Schedule, Charts (Planner di Teams).
  - Asana: List, Board, Timeline, Calendar, dan lainnya [cuplikan]
    ([Asana: project views](https://help.asana.com/s/article/project-customization-and-views?language=en_US)).
- **Task selesai di board**: Jira menyembunyikan task selesai setelah 1, 2, atau 4 minggu
  ([Atlassian KB](https://support.atlassian.com/jira/kb/kanban-board-shows-or-hides-completed-work-unexpectedly-in-jira-cloud/)).
  ClickUp menyembunyikan task tertutup dengan opsi "Show closed"
  ([ClickUp mobile board](https://help.clickup.com/hc/en-us/articles/7255343771287-Use-Board-view-on-mobile)).
- **Aksesibilitas drag**:
  - WCAG 2.2 SC 2.5.7 (AA): semua fungsi drag harus bisa dicapai "by a single pointer without dragging"
    ([WCAG 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)).
  - Atlassian: "All draggable items should also have the ability to achieve the same outcomes using
    assistive technology friendly controls". Bila item sudah punya menu "…", "put the move actions
    inside of the menu"
    ([Atlassian Pragmatic DnD guidelines](https://atlassian.design/components/pragmatic-drag-and-drop/design-guidelines)).
  - Trello: `<` dan `>` memindahkan kartu ke list sebelah ([Trello shortcuts](https://trello.com/shortcuts)).
  - Asana: "Space + ← / →" memindahkan task ke kolom lain
    ([Asana forum: board keyboard navigation](https://forum.asana.com/t/board-view-meet-keyboard-navigation/1140727)).

### Rekomendasi untuk Palemo

- Validasi transisi di backend dan buka dialog saat drop ke kolom yang butuh input. Pola ini sama
  dengan transisi Jira: drop ke **Review** membuka dialog "Ajukan review", dan kartu kembali ke kolom
  asal bila dialog dibatalkan atau ditolak server.
- Untuk transisi yang tidak diizinkan (misalnya ke **Selesai** tanpa persetujuan), tampilkan alasan
  yang menyebut langkah yang benar, bukan error generik. Pesan Jira ("Something isn't letting us
  move…") adalah contoh yang perlu dihindari [inferensi]. Tandai kolom tujuan yang tidak valid saat
  drag dimulai [inferensi; perilaku Jira untuk ini tidak terkonfirmasi].
- Setiap kartu punya menu ⋯ berisi **Pindah ke ‹status›** yang memakai aturan transisi yang sama, sesuai
  WCAG 2.5.7 dan Atlassian. Pintasan keyboard bersifat tambahan.
- Kartu memuat judul, PIC (avatar stack), tenggat, prioritas, dan konteks (project/KPI); tidak lebih
  dari ±3 field tambahan, seperti di Jira.
- Kolom **Selesai** menampilkan task yang selesai dalam rentang terbatas (mis. 14 hari) dengan link ke
  daftar lengkap. Ini mengikuti Jira, dan sekaligus mencegah bacaan tak terbatas.
- Batas WIP dan swimlane bukan kebutuhan awal. Bila ditambah, batas WIP cukup berupa tanda visual,
  seperti di Jira dan ClickUp.

### Kesesuaian dengan rencana

- **Setuju**: drag yang divalidasi backend, Review lewat dialog ajukan, dan Selesai hanya lewat
  persetujuan reviewer (Jira transition screen, Planner "Required approval").
- **Syarat**: alternatif tanpa drag di menu kartu wajib ada, karena WCAG 2.5.7 tingkat AA.

## 4. Pekerjaan saya, inbox, dan beranda

### Temuan

| Aplikasi | Pengelompokan | Akses ke task selesai |
|---|---|---|
| monday "My work" | Past dates, Today, This week, Next week, Later, Without a date | Toggle "Hide done items" |
| ClickUp "My Work" | Tab To Do (Today, Overdue, Next, Unscheduled), Done, Delegated | Tab Done |
| Planner "My Tasks" | Late, Today, Tomorrow, This week, Next week, Future, No date | Kolom Completed bila dikelompokkan per progres |
| Asana "My tasks" | Recently assigned + section buatan user; auto-promote antarsection dihapus, diganti Rules | Filter Incomplete / Completed / All |
| Linear "My issues" | Tab Assigned, Created, Subscribed, Activity; selesai di grup terakhir | Grup terakhir |
| Jira "For you" | Item yang dikunjungi, ditugaskan, dibintangi | Dropdown "Assigned to me" tidak memuat Done |

- **monday**: enam bagian tanggal, ditambah opsi "Hide done items". Batasnya 50 board atau 1.000 item
  ([monday: My Work](https://support.monday.com/hc/en-us/articles/360019300579-My-Work)).
- **ClickUp**: "To Do, Done, and Delegated". Isi To Do: Today, Overdue, Next ("due date in the
  future"), dan Unscheduled
  ([ClickUp: My Work card](https://help.clickup.com/hc/en-us/articles/18947060934423-Use-the-My-Work-card)).
- **Planner**: kolom tenggat "Late, Today, Tomorrow, This week, Next week, and Future, and No date"
  ([Planner blog, 2025-02-03](https://techcommunity.microsoft.com/blog/plannerblog/new-and-improved-board-view-in-my-tasks-and-my-day/4372396)).
- **Asana**: "My Tasks will no longer auto-promote tasks between those sections". Pengguna membuat
  ulang section Today, Upcoming, dan Later dengan Rules
  ([Asana: customize My tasks](https://asana.com/inside-asana/customize-my-tasks)).
  - Secara default "only incomplete tasks will appear" [cuplikan]
    ([Asana: My tasks](https://help.asana.com/s/article/my-tasks?language=en_US)).
- **Linear**: Assigned diurutkan menurut fokus dan diakhiri "triage, backlog, and completed work"
  ([Linear: My issues](https://linear.app/docs/my-issues)).
- **Jira**: "For you" ([Jira: your work](https://support.atlassian.com/jira-software-cloud/docs/navigate-to-your-work/)).
  Dropdown "Assigned to me" tidak memuat item berstatus Done
  ([Atlassian KB](https://support.atlassian.com/jira/kb/unable-to-see-issues-in-the-your-work-dropdown-list-under-the-assigned-to-me-tab/)).
- **Trello**: profil › Cards ([Trello: my work](https://support.atlassian.com/trello/docs/my-work/)).
  Akses kartu selesai: tidak terkonfirmasi.

### Rekomendasi untuk Palemo

- Urutan kelompok: **Terlambat**, **Hari ini**, **Minggu ini**, **Nanti**, **Tanpa tenggat**. Ini
  gabungan pola monday, ClickUp, dan Planner. Kelompok kosong disembunyikan.
- Task selesai diakses lewat filter atau tab terpisah ("Selesai atau ditolak"), tidak dicampur dengan
  daftar terbuka. Ini sama dengan ClickUp (Done), Asana (filter), dan monday (toggle).
- Pertahankan "Muat task lainnya" dan batas per halaman. monday juga membatasi jumlah item.

### Kesesuaian dengan rencana

- **Setuju** untuk kelompok terlambat, hari ini, dan minggu ini, serta filter "Selesai atau ditolak".
- **Perlu penyesuaian kecil**: kelompok "Nanti" dan "Tanpa tenggat" belum eksplisit di PLAN.md. Ketiga
  aplikasi pembanding memisahkan task tanpa tenggat.

## 5. Membuat dan mengubah dokumen

### Temuan

- **Membuat dokumen baru**:
  - Google Docs: "under 'Start a new document,' click Blank". Ada juga URL docs.google.com/create
    ([Docs: create](https://support.google.com/docs/answer/7068618)) dan docs.new
    ([Workspace: shortcut URL](https://support.google.com/a/users/answer/9308871?hl=en)).
  - Dokumen baru bernama "Untitled document" sampai diganti
    ([Workspace: Docs](https://support.google.com/a/users/answer/9300311)).
  - Notion: tombol 📝 di sidebar atau Cmd/Ctrl+N
    ([Notion: first page](https://www.notion.com/help/create-your-first-page)).
  - Confluence: tombol **Create** → Page, yang mulai "in draft mode"
    ([Confluence: create, edit, publish](https://support.atlassian.com/confluence-cloud/docs/create-edit-and-publish-a-page/)).
  - Tidak ada satu pun yang meminta jenis, divisi, atau izin sebelum editor terbuka.
- **Privasi awal**:
  - Google: dokumen baru "is set to Restricted by default"; "Only you and the specific people you
    explicitly invite can access it"
    ([Docs: general access](https://support.google.com/docs/answer/10381817?hl=en)).
  - Confluence: draf hanya bisa dilihat "Only you! No one can find or view your drafts unless you take
    specific actions". Setelah publish, perubahan baru muncul sebagai badge "unpublished changes"
    (Confluence create, edit, publish).
- **Autosave**:
  - Google: "automatically saves your changes as you type"
    ([Docs: save](https://support.google.com/docs/answer/49114?hl=en&co=GENIE.Platform%3DDesktop)).
  - Confluence: "autosaves as you go" (Confluence create, edit, publish).
  - Microsoft: AutoSave menyimpan "every few seconds"
    ([Microsoft: AutoSave](https://support.microsoft.com/en-us/office/collab-files/what-is-autosave)).
  - Teks indikator Google ("Saving…", "Saved to Drive"): tidak terkonfirmasi di halaman resmi.
- **Riwayat versi**:
  - Google: dibuka dari "Last edit". Versi bisa dinamai lewat "Name this version" supaya "your versions
    aren't merged". Ada filter "Only show named versions" dan batas 40 versi bernama per dokumen
    ([Docs: version history](https://support.google.com/docs/answer/190843)).
  - Notion merekam versi "every 10 minutes as you actively edit it" dan dua menit setelah edit terakhir.
    Retensi 7 hari (Free) sampai 90 hari (Business)
    ([Notion: restore content](https://www.notion.com/help/duplicate-delete-and-restore-content)).
  - Microsoft: versi tersimpan sekitar setiap 10 menit [cuplikan]
    ([Microsoft: restore previous version](https://support.microsoft.com/en-us/office/collab-files/restore-a-previous-version-of-a-file-without-unwanted-changes)).
  - Confluence: memulihkan versi lama "creates a copy of that old version as the latest version"
    (Confluence create, edit, publish). Pola ini sama dengan "Pulihkan versi" di Palemo.
- **Layar penuh**:
  - Google: full screen "Hides the menu and toolbar … press Esc"
    ([Docs: full screen](https://support.google.com/docs/answer/99753?hl=en&co=GENIE.Platform%3DDesktop)).
  - Google: "Hide the menus (compact mode): Ctrl + Shift + f"
    ([Docs: shortcuts](https://support.google.com/docs/answer/179738?hl=en&co=GENIE.Platform%3DDesktop)).
  - Notion: opsi "Full width" di menu `•••`
    ([Notion: customize](https://www.notion.com/help/customize-and-style-your-content)).
- **Tombol Bagikan dan menu ⋯**:
  - Google: "Share in the top right of your document" (Docs general access).
  - Notion: "Select `Share` at the top of any page"
    ([Notion: sharing](https://www.notion.com/help/sharing-and-permissions)).
  - Confluence: menu More actions memuat Version history, Copy, Move, Export, dan "Archive and delete"
    ([Confluence: content layout](https://support.atlassian.com/confluence-cloud/docs/get-to-know-the-new-and-simplified-content-layout/)).
    Letak tombol Share Confluence: [cuplikan].
  - Polanya: Share adalah tombol terlihat di kanan atas, sedangkan riwayat versi, salin, pindah,
    ekspor, dan hapus ada di menu ⋯.

### Rekomendasi untuk Palemo

- **Dokumen baru** = satu klik yang langsung membuka editor dengan judul sementara "Dokumen tanpa
  judul". Jenis, divisi, dan berbagi diisi dari panel atau dialog **Bagikan** sebelum dokumen dibagikan,
  bukan sebagai form sebelum editor.
- **Draf privat** sampai dibagikan atau dipublikasikan, seperti draf Confluence dan Restricted di Google.
  Tampilkan status "Draf · hanya Anda" di dekat judul.
- **Indikator simpan** di dekat judul: "Menyimpan…" lalu "Tersimpan" dengan waktu relatif, dan
  "Tidak tersimpan, coba lagi" saat gagal. Indikator Google sendiri tidak terkonfirmasi; ini
  rekomendasi [inferensi].
- **Versi**: satu versi per sesi edit sudah sejalan dengan Notion (10 menit + 2 menit setelah edit
  terakhir) dan Microsoft (±10 menit). Tambahkan "Namai versi ini" dan filter "Hanya versi bernama"
  seperti Google.
- **Bagikan** tetap tombol terlihat di header editor dan halaman detail. Riwayat versi, unduh .docx,
  salin link, dan hapus ada di menu ⋯.
- **Layar penuh**: editor memakai seluruh viewport dengan jalan keluar yang jelas (tombol Kembali dan
  Esc), seperti full screen Google.

### Kesesuaian dengan rencana

- **Setuju**: tombol "Dokumen baru" satu klik, editor seukuran viewport, autosave, draf privat sampai
  dibagikan, satu versi per sesi + versi bernama, dan aksi sekunder di menu ⋯.
- **Bertentangan**: bila **Bagikan** ikut dimasukkan ke menu ⋯. Google, Notion, dan Confluence
  menaruhnya sebagai tombol terlihat.
- **Bertentangan dengan PLAN.md saat ini**: PLAN.md §4 (`/knowledge/new`) masih meminta judul, jenis,
  dan divisi/berbagi sebelum editor. Tidak ada aplikasi pembanding yang melakukannya. Rencana
  "satu klik" yang baru sudah benar; PLAN.md perlu diperbarui.

## 6. Halaman detail

### Temuan

| Aplikasi | Aktivitas, komentar, riwayat | Metadata | ID terlihat | Aksi sekunder |
|---|---|---|---|---|
| Jira | Bagian "Activity" inline di bawah konten (All, Comments, History, Work log) | Panel kanan "Details" | Ya, key `ABC-123` + salin link | ••• (Clone, Delete) |
| Linear | Aktivitas dan komentar di bawah issue | Sidebar properti kanan | Ya, `ENG-123` | Menu kontekstual |
| Asana | Feed aktivitas + komentar di bawah panel task [cuplikan] | Field di atas panel | Tidak terkonfirmasi | Menu tiga titik [cuplikan] |
| ClickUp | Panel Activity/Comments di kanan [cuplikan] | Field di atas | Ya, task ID + salin [cuplikan] | Menu elipsis berisi Copy ID [cuplikan] |
| monday | Tab Updates + Activity Log di kartu item [cuplikan] | Kolom board | Opsional (kolom Item ID) [cuplikan] | — |
| Trello | Komentar/aktivitas di bawah card back | Di card back | Tidak | Menu Actions |
| Confluence | Komentar halaman di bawah + panel komentar; riwayat versi di More actions | Byline | Tidak | More actions (•••) |
| Notion | Komentar di atas halaman atau panel 💬; riwayat versi di ••• | Properti di atas | Tidak | ••• |

- **Jira**:
  - "scroll down the work item and find the Activity section"
    ([Jira: activity](https://support.atlassian.com/jira-software-cloud/docs/what-are-the-different-types-of-activity-on-an-issue/)).
  - Field konteks ada "down the right side of the work item"
    ([Jira: issue layout](https://support.atlassian.com/jira-cloud-administration/docs/configure-issue-layout/)).
  - Key "ABC-123" dan ikon salin link: [Jira: watch, share, comment](https://support.atlassian.com/jira-software-cloud/docs/watch-share-and-comment-on-a-work-item/).
  - Clone dan Delete di menu •••: [Jira: clone](https://support.atlassian.com/jira-software-cloud/docs/clone-an-issue/),
    [Jira: delete](https://support.atlassian.com/jira-software-cloud/docs/create-edit-and-delete-work-items-on-the-board/).
- **Linear**:
  - Kotak komentar "at the bottom of an issue" dan "the activity section"
    ([Linear: comments](https://linear.app/docs/comment-on-issues)).
  - Sidebar properti ([Linear changelog 2026-07-23](https://linear.app/changelog/2026-07-23-agent-assisted-editing)).
  - ID "#ENG-123" ([Linear: creating issues](https://linear.app/docs/creating-issues)).
- **Asana** [cuplikan]:
  - "A task's comments will appear at the bottom of the task details pane"
    ([Asana: comments](https://help.asana.com/s/article/task-comments-and-attachments?language=en_US)).
  - Menu tiga titik dan "Copy task link" ([Asana: task actions](https://help.asana.com/hc/en-us/articles/14005479486235-Task-actions)).
- **ClickUp** [cuplikan]:
  - Activity dan Comments ([ClickUp: activity](https://help.clickup.com/hc/en-us/articles/29723182607127-Task-activity-and-comments)).
  - Task ID ([ClickUp: task IDs](https://help.clickup.com/hc/en-us/articles/6309890818071-Intro-to-task-IDs)).
  - Menu pengaturan task ([ClickUp: task settings menu](https://help.clickup.com/hc/en-us/articles/34908401465111-Task-settings-menu)).
- **monday** [cuplikan]:
  - Activity Log ([monday: Activity Log](https://support.monday.com/hc/en-us/articles/115005310745-The-Activity-Log)).
  - Item ID ([monday: Item ID column](https://support.monday.com/hc/en-us/articles/360001263345-The-Item-ID-Column)).
- **Trello**: menu Actions di kanan atas; komentar dan aktivitas dibuka dan ditutup dari navigasi bawah
  card back ([Trello: new card back](https://support.atlassian.com/trello/docs/new-card-back/)).
- **Confluence**:
  - Komentar halaman "at the bottom of the screen"
    ([Confluence: comments](https://support.atlassian.com/confluence-cloud/docs/comment-on-pages-and-blog-posts/)).
  - Riwayat versi di More actions (Confluence content layout).
- **Notion**: komentar dan panel 💬 ([Notion: comments](https://www.notion.com/help/comments-mentions-and-reminders)).
- **Panel "Dipakai di"**: backlink atau panel "Dipakai di" tidak diteliti dan tidak terkonfirmasi untuk
  aplikasi mana pun.
- **[inferensi]** ID terlihat hanya pada aplikasi yang punya key pendek yang dibaca manusia
  (`ABC-123`, `ENG-123`). Aplikasi dengan ID panjang (monday) menyembunyikannya kecuali diminta.

### Rekomendasi untuk Palemo

- **Aktivitas**:
  - Untuk task, letakkan riwayat review (keputusan dan alasan revisi) inline di halaman. Jira, Linear,
    Asana, dan Confluence semuanya menaruh aktivitas inline di bawah konten.
  - Riwayat perubahan lengkap boleh tetap di sheet samping, terutama di halaman yang padat (objective,
    project).
  - Minimal, tampilkan 3–5 kejadian terakhir inline dengan "Lihat semua aktivitas" yang membuka sheet.
- **Aksi**: satu aksi utama terlihat per role. Bagikan atau Ubah juga terlihat; salin link, salin ID,
  duplikat, pindah, dan hapus di menu ⋯.
- **ID**: UUID tidak ditampilkan di header. "Salin ID" di menu ⋯ dan "Salin link" sudah cukup. Bila
  kelak dibutuhkan rujukan lisan, pertimbangkan key pendek bergaya Jira/Linear [inferensi].
- **Halaman knowledge**: tata letak yang mengutamakan dokumen sesuai Confluence dan Notion. Outline
  dan chip "Dipakai di" adalah rancangan Palemo sendiri tanpa pembanding terverifikasi. Uji lewat
  journey, bukan klaim benchmark.

### Kesesuaian dengan rencana

- **Perlu penyesuaian**: memindahkan seluruh aktivitas ke sheet samping bertentangan dengan pola umum
  aktivitas inline (Jira, Linear, Asana, Confluence). Sheet samping memang dipakai (ClickUp, panel
  komentar Notion dan Confluence), tetapi biasanya sebagai tambahan, bukan satu-satunya tempat.
- **Setuju**: aksi sekunder di menu ⋯, Salin ID di menu, dan tata letak yang mengutamakan dokumen.

## 7. Waktu relatif vs absolut

### Temuan

| Sumber | Ambang relatif → absolut | Waktu lengkap |
|---|---|---|
| Atlassian Design System | Relatif sampai 7 hari ("1 week ago"); "> 7 days ago" = tanggal | "always provide a way … usually via a tooltip" |
| GitHub `relative-time-element` | Default `P30D` (30 hari), lalu "on Apr 1, 2014" | `title` default; `no-title` karena title tidak aksesibel |
| GitHub Primer | Relatif di bawah 1 bulan; tahun ditampilkan hanya bila beda tahun | Contoh Tooltip berisi tanggal lengkap |
| Material (m1) | Dibulatkan ke bawah; "yesterday/tomorrow"; tanpa tahun di tahun berjalan | — |
| SAP Fiori | ±6 hari dari hari ini [cuplikan] | — |
| Microsoft, Google dev style, GOV.UK | Tidak memberi ambang relatif; utamakan waktu tepat | — |

- **Atlassian**: "2 days ago < 7 days | x days ago", "7 days ago | 1 week ago", "> 7 days ago | Date
  stamp", dan "You should always provide a way for people to see the actual timestamp, usually via a
  tooltip" ([Atlassian: date and time](https://atlassian.design/foundations/content/date-time)).
- **GitHub**: "The default value for this is `P30D`". `title` bisa dimatikan karena "The `title`
  attribute is inaccessible to screen reader and keyboard users"
  ([github/relative-time-element](https://github.com/github/relative-time-element)).
  - Primer: "Use precise dates when the user needs to know the exact time of past dates"
    ([Primer RelativeTime](https://primer.style/product/components/relative-time/guidelines)).
- **Material**: "Approximate time rounds down" dan "Within the current calendar year, display the date
  without the year" ([Material data formats](https://m1.material.io/patterns/data-formats.html)).
- **SAP Fiori** [cuplikan]:
  [Fiori formatting dates](https://www.sap.com/design-system/fiori-design-web/v1-142/foundations/best-practices/ui-elements/formatting/formatting-dates).
- **Tanpa ambang relatif**:
  - Microsoft Writing Style Guide ([date-time terms](https://learn.microsoft.com/en-us/style-guide/a-z-word-list-term-collections/term-collections/date-time-terms)).
  - Google developer style ([dates and times](https://developers.google.com/style/dates-times)).
  - GOV.UK ([A–Z style guide](https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/style-guides/a-to-z-style-guide/)).
- **Slack**: hover tanggal lengkap dan pembatas "Today/Yesterday" tidak terkonfirmasi di help center.

### Rekomendasi untuk Palemo

- Pertahankan relatif di bawah 7 hari, lalu tanggal absolut (tahun hanya bila beda tahun). Ambang ini
  sama dengan Atlassian, dan aturan tahun sama dengan Material dan Primer.
- Pertahankan waktu lengkap yang bisa dibuka dengan tap dan keyboard, bukan lewat `title` saja. Ini
  sejalan dengan catatan GitHub soal `title`.
- Tenggat dan log audit tetap absolut, sejalan dengan Primer ("precise dates for future relevant
  dates") dan Google ("Use exact times when possible").

### Kesesuaian dengan rencana

**Setuju.**

## 8. Label "tampilkan lebih banyak / lebih sedikit"

### Temuan

- **IBM Carbon**:
  - "The 'Show more' button is used when there is a significant amount of overflow content" dan
    "If needed, a 'Show less' can be used to again hide the content".
  - "Load more" dipakai bila performa menjadi pertimbangan.
  - "Truncation should not be used on page headers, titles, labels, error messages…"
  - [Carbon overflow content](https://carbondesignsystem.com/patterns/overflow-content/).
- **Google Wear OS**: default "Show more" untuk daftar dan "More" untuk teks
  ([Wear OS expandable item](https://developer.android.com/design/ui/wear/guides/components/expandable-item)).
- **GOV.UK**: accordion memakai "show"/"hide" dengan teks tersembunyi bagi pembaca layar
  ([GOV.UK accordion](https://design-system.service.gov.uk/components/accordion/)). Komponen Details
  tidak boleh menyembunyikan informasi yang dibutuhkan mayoritas pengguna
  ([GOV.UK details](https://design-system.service.gov.uk/components/details/)).
- **WAI-ARIA disclosure**: tombol memakai `aria-expanded="true|false"`
  ([APG disclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/)).
- **Atlassian, Material 3, Microsoft**: pedoman label show more/less tidak ditemukan (tidak
  terkonfirmasi).
- **Terjemahan Indonesia resmi Google** (file terjemahan Chromium milik Google, dicocokkan per ID pesan
  dengan versi Inggris):
  - "Show more" = **"Tampilkan lebih banyak"**
  - "Show less" = **"Tampilkan lebih sedikit"**
  - "See more" = **"Lihat lebih banyak"**
  - Sumber: [components_strings_id.xtb](https://raw.githubusercontent.com/chromium/chromium/main/components/strings/components_strings_id.xtb),
    [generated_resources_id.xtb](https://raw.githubusercontent.com/chromium/chromium/main/chrome/app/resources/generated_resources_id.xtb).
  - "Selengkapnya" tidak muncul berdiri sendiri; hanya dalam frasa seperti "Detail selengkapnya" dan
    "Info selengkapnya".
- **"Selengkapnya" berdiri sendiri** di produk Microsoft, Meta, atau YouTube: tidak terkonfirmasi dari
  sumber primer.

### Rekomendasi untuk Palemo

- Pakai pasangan yang simetris. Pilihan yang terverifikasi adalah **"Tampilkan lebih banyak" /
  "Tampilkan lebih sedikit"** (Chromium).
- Bila "Selengkapnya" dipertahankan karena lebih pendek, pasangannya sebaiknya juga satu kata yang
  setara, dan keputusan ini dicatat sebagai pilihan gaya Palemo, bukan konvensi terverifikasi
  [inferensi].
- Untuk daftar yang memuat data dari server, pakai "Muat … lainnya", sejalan dengan "Load more" di
  Carbon. Palemo sudah melakukannya.
- Tombol memakai `aria-expanded`, dan judul atau label tidak pernah dipotong (Carbon).

### Kesesuaian dengan rencana

**Perlu penyesuaian.** "Selengkapnya" / "Lebih sedikit" (`src/locales/id/messages.po`) tidak simetris dan
tidak terkonfirmasi sebagai konvensi. Padanan Google yang terverifikasi adalah "Tampilkan lebih banyak" /
"Tampilkan lebih sedikit".

## 9. Istilah progres KPI/OKR dan alur check-in

### Temuan

| Produk | Nilai | Status | Check-in |
|---|---|---|---|
| Perdoo | start value, target, current value | Accomplished, On track, Needs attention, Off track, No status; diisi otomatis dari nilai dan tanggal, bisa diubah | Tombol "Update"; laporan Weekly–Quarterly; pengingat hanya selama ada yang jatuh tempo |
| Lattice | Start, Target; update per increment atau total | On track, Progressing, Off track (maks. 3, bisa diganti nama) | Update progres |
| 15Five | progress value / metric | On track, Behind, At risk | Di Check-in mingguan; komentar opsional |
| Asana Goals | initial, target, current value | on track, at risk, off track; penutupan: achieved, partial, missed, dropped | Update manual; tidak ada pengingat check-in |
| Viva Goals (pensiun 31-12-2025) | Actual vs Expected | On Track, Behind, At Risk (dari selisih), Postponed, Closed | Pengingat default setiap Senin 09.00; catatan check-in |
| Weekdone | — | — | "weekly progress, plans and problems" (PPP) |

- **Perdoo**:
  - Status: "Needs attention: You're falling behind, but can still achieve the goal with support" dan
    "Perdoo sets the status on every update based on the value and the date"
    ([Perdoo: goal statuses](https://support.perdoo.com/en/articles/4640875-goal-statuses)).
  - KPI ditampilkan sebagai "The current value, the current target, and the last update"
    ([Perdoo: KPIs](https://support.perdoo.com/en/articles/2298599-add-kpis-for-a-team)).
  - Laporan progres ([Perdoo: progress reports](https://support.perdoo.com/en/articles/3931667-progress-reports)).
- **Lattice**:
  - Status ([Lattice: statuses](https://help.lattice.com/hc/en-us/articles/4419886422039),
    [Lattice: progress](https://help.lattice.com/hc/en-us/articles/1500001282601)).
  - Increment vs total ([Lattice: update progress](https://help.lattice.com/en-us/articles/15179356-update-goal-progress-increment-vs-total)).
  - Tidak tersedia dalam bahasa Indonesia
    ([Lattice: supported languages](https://help.lattice.com/hc/en-us/articles/4409572697239-Lattice-Supported-Languages)).
- **15Five**: [15Five: objectives check-in](https://success.15five.com/hc/en-us/articles/50988672353179).
- **Asana Goals**:
  - Field nilai di API ([Asana API: goal metric](https://developers.asana.com/reference/creategoalmetric)).
  - Status dan update manual ([Asana Goals](https://asana.com/features/goals-reporting/goals.md)).
  - Asana tersedia dalam bahasa Indonesia sejak Mei 2022
    ([Asana ID: what's new](https://asana.com/id/inside-asana/whats-new-may)).
  - Label statusnya: "sesuai rencana, berisiko, atau tidak sesuai rencana", ditambah istilah "progres"
    dan "pembaruan status" ([Asana ID: goals](https://asana.com/id/features/goals-reporting/goals.md)).
- **Viva Goals**:
  - Pensiun ([Viva Goals retirement FAQ](https://learn.microsoft.com/en-us/viva/goals/goals-retirement-faq)).
  - Status ([Viva Goals: progress status](https://learn.microsoft.com/en-us/viva/goals/track-okr-progress-status)).
  - Pengingat ([Viva Goals: reminders](https://learn.microsoft.com/en-us/viva/goals/check-in-reminders)).
- **Weekdone**: [App Store Weekdone](https://apps.apple.com/us/app/weekdone/id668008030). Help center
  tidak terbaca, jadi form check-in tidak terkonfirmasi.
- **Istilah Indonesia dari sumber primer**:
  - **PermenPANRB 53/2014 (SAKIP)**: IKU adalah "ukuran keberhasilan yang menggambarkan kinerja utama".
    Laporan kinerja "Membandingkan antara target dan realisasi kinerja tahun ini" dan "realisasi kinerja
    serta capaian kinerja"
    ([BPK: PermenPANRB 53/2014](https://peraturan.bpk.go.id/Details/132771/permen-pan-rb-no-53-tahun-2014)).
  - **PermenPANRB 6/2022 (SKP)**:
    - Rencana kinerja memuat "indikator kinerja individu dan target".
    - Periode: "harian; mingguan; bulanan; triwulanan; semesteran; dan/atau tahunan".
    - Pimpinan wajib "pemantauan kinerja".
    - [Berita Negara 2022/155](https://www.peraturan.go.id/files/bn155-2022.pdf).
  - **Laporan Kinerja BKN 2024**: kolom tabel "Target Kinerja | Realisasi | Capaian"
    ([BKN LKj 2024](https://www.bkn.go.id/wp-content/uploads/2021/09/Laporan-Kinerja-Pengawasan-dan-Pengendalian-Tahun-2024.pdf)).
  - **PER-11/MBU/11/2020 (BUMN)**:
    - "Indikator Kinerja Utama atau Key Performance Indicator", "Pembobotan KPI", total bobot 100.
    - "realisasi akhir masing-masing variabel KPI maksimal sebesar 110%".
    - Lembar KPI berisi Target, Frekuensi, Polaritas, dan Unit Pemilik KPI
      ([PER-11/MBU/11/2020](https://peraturan.bpk.go.id/Download/174869/PER-11-MBU-11-2020.pdf)).
    - Status berlaku regulasi ini belum diperiksa; Telkom AR 2024 merujuk PER-3/MBU/03/2023.
  - **Bank Mandiri**: penilaian kinerja direksi memakai kolom "KPI | Bobot | Ukuran | Nilai"
    ([Bank Mandiri 2025](https://www.bankmandiri.co.id/documents/38268824/0/Penilaian+Kinerja+Direksi+-+2025+%28Bahasa%29.pdf/517f17f6-ef9e-c1c8-3454-97daa4290f2c?t=1795480883987)).
  - **KBBI**:
    - capaian = "hasil mencapai" ([KBBI capaian](https://kbbi.kemendikdasmen.go.id/entri/capaian))
    - realisasi = "pelaksanaan yang nyata" ([KBBI realisasi](https://kbbi.kemendikdasmen.go.id/entri/realisasi))
    - pencapaian = "apa yang telah dicapai" ([KBBI pencapaian](https://kbbi.kemendikdasmen.go.id/entri/pencapaian))
  - **Tidak terkonfirmasi** sebagai frasa baku dari sumber primer: "persentase capaian", "realisasi
    terhadap target", "nilai dasar"/"baseline", dan "skor" sebagai kolom KPI.

### Rekomendasi untuk Palemo

| Konsep (en) | Istilah Indonesia | Dasar |
|---|---|---|
| Target | **Target** | PermenPANRB 53/2014, PER-11, BKN [resmi] |
| Actual / current value | **Realisasi** | PermenPANRB 53/2014, BKN [resmi] |
| Achievement % | **Capaian** (dalam %) | BKN, PermenPANRB 53/2014 [resmi] |
| Weight | **Bobot** | PER-11, Bank Mandiri [resmi] |
| Direction | **Arah** di UI; **Polaritas** sebagai istilah di tooltip | PER-11 [resmi]; pilihan "Arah" adalah rekomendasi |
| Baseline | **Nilai awal** (rekomendasi) | Belum terkonfirmasi; Asana/Perdoo memakai "start value" |
| Check-in | **Isi realisasi** (aksi), **Realisasi periode ‹x›** (catatan) | Rekomendasi; tidak ada padanan regulasi untuk "check-in" |
| On track / At risk / Off track | **Sesuai rencana / Berisiko / Tidak sesuai rencana** | Asana ID [resmi] |
| Period | **Periode**: bulanan, triwulanan, semesteran, tahunan | PermenPANRB 6/2022 [resmi] |

Form isi realisasi yang umum terdiri dari nilai baru, status yang terisi otomatis tetapi bisa
dikoreksi, dan catatan opsional (Perdoo, 15Five, Viva Goals). Pengingat hanya muncul selama ada
periode yang jatuh tempo, seperti di Perdoo.

### Kesesuaian dengan rencana

- **Setuju**: Target, Realisasi, Capaian, Bobot, dan "Isi realisasi" sesuai dengan regulasi dan laporan
  kinerja Indonesia. Batas capaian per KPI (120%) sejalan dengan praktik pembatasan (BUMN 110%; BKN
  tampak membatasi di 120%).
- **Perlu penyesuaian kecil**: label status "Sesuai jalur" bukan istilah yang terverifikasi. Asana versi
  Indonesia memakai "Sesuai rencana". "Terlambat" untuk risiko `late` juga sudah dicatat PLAN.md sebagai
  sumber kebingungan dengan tenggat (JR4-01).

## 10. Letak pengaturan tema

### Temuan

| Produk | Letak | Bukti |
|---|---|---|
| Jira | Avatar → Appearance → mode tampilan (Match system / Light / Dark) | [cuplikan] |
| Bitbucket (Atlassian) | "Your profile" → Theme | [resmi] |
| ClickUp | Avatar → Themes; juga My Settings dan command bar | [cuplikan] |
| monday.com | Foto profil → opsi tema (light / dark / night) | [cuplikan] |
| Trello | Lingkaran di kanan atas (menu akun), menurut blog resmi 2023 | [resmi] |
| Asana | Profil → Settings → Display | [cuplikan] |
| Notion | Settings → Preferences → Appearance; pintasan Cmd/Ctrl+Shift+L | [resmi] |
| Linear | Preferences → Interface and theme | [resmi] |
| GitHub | Profil → Settings → Appearance; juga command palette | [resmi] |
| Slack | Foto profil → Preferences → Appearance | [resmi] |
| Google Drive | Settings → Appearance | [resmi] |
| Confluence | Pilihan Light/Dark pribadi ada; jalur menunya tidak terkonfirmasi | [resmi] sebagian |
| Planner | Tidak terkonfirmasi | — |

Sumber:

- [Jira display mode](https://support.atlassian.com/jira-product-discovery/docs/change-your-display-mode-in-jira-product-discovery-and-sync-across-other)
- [Bitbucket theme](https://support.atlassian.com/bitbucket-cloud/docs/change-your-theme/)
- [ClickUp dark mode](https://help.clickup.com/hc/en-us/articles/6309134405655-Dark-Mode)
- [monday themes](https://support.monday.com/hc/en-us/articles/360017414139-monday-com-display-themes-light-dark-and-night-mode)
- [Trello dark mode](https://www.atlassian.com/blog/trello/introducing-trello-dark-mode)
- [Asana display settings](https://help.asana.com/s/article/display-settings)
- [Notion account settings](https://www.notion.com/help/account-settings)
- [Linear preferences](https://linear.app/docs/account-preferences)
- [GitHub theme settings](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-user-account-settings/managing-your-theme-settings)
- [Slack dark mode](https://slack.com/help/articles/360019434914-Use-dark-mode-in-Slack)
- [Drive dark mode](https://workspaceupdates.googleblog.com/2024/04/dark-mode-now-available-in-google-drive.html)
- [Confluence theme](https://support.atlassian.com/confluence-cloud/docs/apply-a-theme-to-a-site/)

Polanya: tema selalu dicapai lewat avatar atau menu akun. Produk Atlassian, ClickUp, dan monday
menaruhnya langsung di menu itu; GitHub, Slack, Asana, Notion, dan Linear menaruhnya di halaman
pengaturan yang dibuka dari menu akun. Hampir semuanya punya opsi "ikuti sistem".

### Rekomendasi untuk Palemo

- Pertahankan dua jalan: grup **Tema** (Terang, Gelap, Sistem) langsung di menu akun, dan pengaturan
  yang sama di **Pengaturan saya**.
- Default **Sistem**.

### Kesesuaian dengan rencana

- **Setuju.**
- **Catatan**: `UX-GUIDELINES.md` saling bertentangan.
  - Bagian navigasi ponsel: "bahasa dan tema diatur hanya di **Pengaturan saya** … bukan di sheet atau
    menu akun".
  - "Pengaturan pribadi di menu akun": tema "juga bisa diganti langsung di menu akun … dan di region
    **Akun** sheet **Lainnya**".
  - Salah satunya perlu diselaraskan.

## Daftar perubahan berprioritas

### P1

1. **Tombol Bagikan terlihat, bukan di menu ⋯**, di editor Wordcraft dan halaman detail knowledge.
   Sumber: [Docs general access](https://support.google.com/docs/answer/10381817?hl=en),
   [Notion sharing](https://www.notion.com/help/sharing-and-permissions).
2. **"Dokumen baru" langsung membuka editor**. Judul sementara dipakai; jenis, divisi, dan berbagi diisi
   sesudahnya. PLAN.md `/knowledge/new` diperbarui. Sumber:
   [Docs create](https://support.google.com/docs/answer/7068618),
   [Notion first page](https://www.notion.com/help/create-your-first-page),
   [Confluence create](https://support.atlassian.com/confluence-cloud/docs/create-edit-and-publish-a-page/).
3. **Alternatif tanpa drag di kanban**: menu kartu "Pindah ke ‹status›" dengan aturan transisi yang
   sama. Sumber: [WCAG 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html),
   [Atlassian Pragmatic DnD](https://atlassian.design/components/pragmatic-drag-and-drop/design-guidelines).
4. **Satu PIC per KPI**, atau minimal satu "PIC utama" di KPI dan task. Sumber:
   [Asana why one assignee](https://asana.com/resources/why-one-assignee),
   [Linear assigning](https://linear.app/docs/assigning-issues),
   [PER-11/MBU/11/2020](https://peraturan.bpk.go.id/Download/174869/PER-11-MBU-11-2020.pdf).
5. **Reviewer terlihat sebelum pengajuan**, dengan asal rantainya, di fakta task dan dialog "Ajukan
   review". Sumber: [Teams task requirements](https://support.microsoft.com/en-gb/teams/shifts/set-requirements-for-task-completion-in-a-task-list),
   [JSM approvals](https://support.atlassian.com/jira-service-management-cloud/docs/add-an-approval-to-a-workflow/).

### P2

6. **Aktivitas inline ringkas** (riwayat review dan beberapa kejadian terakhir) dengan "Lihat semua
   aktivitas" ke sheet. Sumber: [Jira activity](https://support.atlassian.com/jira-software-cloud/docs/what-are-the-different-types-of-activity-on-an-issue/),
   [Linear comments](https://linear.app/docs/comment-on-issues),
   [Confluence comments](https://support.atlassian.com/confluence-cloud/docs/comment-on-pages-and-blog-posts/).
7. **Versi bernama**: "Namai versi ini" dan filter "Hanya versi bernama". Sumber:
   [Docs version history](https://support.google.com/docs/answer/190843).
8. **Indikator simpan** di editor (Menyimpan… / Tersimpan / gagal + coba lagi). Sumber:
   [Confluence create](https://support.atlassian.com/confluence-cloud/docs/create-edit-and-publish-a-page/),
   [Microsoft AutoSave](https://support.microsoft.com/en-us/office/collab-files/what-is-autosave).
9. **Pasangan label lebih banyak/lebih sedikit yang simetris**, misalnya "Tampilkan lebih banyak" /
   "Tampilkan lebih sedikit". Sumber:
   [Chromium id strings](https://raw.githubusercontent.com/chromium/chromium/main/components/strings/components_strings_id.xtb),
   [Carbon overflow](https://carbondesignsystem.com/patterns/overflow-content/).
10. **Kelompok "Nanti" dan "Tanpa tenggat"** di Pekerjaan saya. Sumber:
    [monday My Work](https://support.monday.com/hc/en-us/articles/360019300579-My-Work),
    [ClickUp My Work](https://help.clickup.com/hc/en-us/articles/18947060934423-Use-the-My-Work-card),
    [Planner blog](https://techcommunity.microsoft.com/blog/plannerblog/new-and-improved-board-view-in-my-tasks-and-my-day/4372396).

### P3

11. **Label status "Sesuai rencana"** menggantikan "Sesuai jalur". Sumber:
    [Asana ID goals](https://asana.com/id/features/goals-reporting/goals.md).
12. **Avatar stack** maksimal 4–5 + "+N" yang bisa dibuka dengan tap dan keyboard. Sumber:
    [Atlassian Avatar group](https://atlassian.design/components/avatar-group/usage),
    [Fluent AvatarGroup](https://fluent2.microsoft.design/components/web/react/core/avatargroup/usage).
13. **Kolom Selesai di kanban dibatasi rentang waktu**, dengan link ke daftar lengkap. Sumber:
    [Atlassian KB kanban done](https://support.atlassian.com/jira/kb/kanban-board-shows-or-hides-completed-work-unexpectedly-in-jira-cloud/).
14. **Selaraskan kontradiksi letak tema** di `UX-GUIDELINES.md`. Sumber:
    [Bitbucket theme](https://support.atlassian.com/bitbucket-cloud/docs/change-your-theme/),
    [GitHub theme](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-user-account-settings/managing-your-theme-settings).
15. **Batas WIP sebagai tanda visual saja**, bila kelak dibutuhkan. Sumber:
    [Jira columns](https://support.atlassian.com/jira-software-cloud/docs/configure-columns/),
    [ClickUp WIP](https://help.clickup.com/hc/en-us/articles/6304619369623-Work-in-Progress-Limits).

## Sumber

Semua diakses 2026-12-15.

### Asana

- https://asana.com/resources/why-one-assignee [resmi]
- https://developers.asana.com/reference/tasks [resmi]
- https://forum.asana.com/t/a-new-type-of-task-is-available-in-asana-meet-approvals/72774 [resmi, forum vendor]
- https://help.asana.com/s/article/approvals [cuplikan]
- https://help.asana.com/s/article/project-customization-and-views?language=en_US [cuplikan]
- https://forum.asana.com/t/board-view-meet-keyboard-navigation/1140727 [resmi, forum vendor]
- https://asana.com/inside-asana/customize-my-tasks [resmi]
- https://help.asana.com/s/article/my-tasks?language=en_US [cuplikan]
- https://help.asana.com/s/article/task-comments-and-attachments?language=en_US [cuplikan]
- https://help.asana.com/hc/en-us/articles/14005479486235-Task-actions [cuplikan]
- https://help.asana.com/s/article/display-settings [cuplikan]
- https://asana.com/features/goals-reporting/goals.md [resmi]
- https://developers.asana.com/reference/creategoalmetric [resmi]
- https://asana.com/id/inside-asana/whats-new-may [resmi]
- https://asana.com/id/features/goals-reporting/goals.md [resmi]

### Atlassian (Jira, JSM, Confluence, Trello, Bitbucket, design system)

- https://support.atlassian.com/jira/kb/automate-ticket-assignment-to-groups-in-jira-cloud/ [cuplikan]
- https://support.atlassian.com/jira-software-cloud/docs/watch-share-and-comment-on-a-work-item/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/available-custom-fields-for-team-managed-projects/ [resmi]
- https://support.atlassian.com/jira-service-management-cloud/docs/add-an-approval-to-a-workflow/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/set-up-approval-steps/ [resmi]
- https://support.atlassian.com/jira-cloud-administration/docs/configure-advanced-issue-workflows/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/configure-columns/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/transition-an-issue/ [resmi]
- https://support.atlassian.com/jira/kb/unable-to-drag-and-drop-issues-between-the-columns-on-the-board/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/configure-swimlanes/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/customize-cards/ [resmi]
- https://support.atlassian.com/jira/kb/kanban-board-shows-or-hides-completed-work-unexpectedly-in-jira-cloud/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/navigate-to-your-work/ [resmi]
- https://support.atlassian.com/jira/kb/unable-to-see-issues-in-the-your-work-dropdown-list-under-the-assigned-to-me-tab/ [resmi]
- https://support.atlassian.com/jira-cloud-administration/docs/configure-issue-layout/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/what-are-the-different-types-of-activity-on-an-issue/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/clone-an-issue/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/create-edit-and-delete-work-items-on-the-board/ [resmi]
- https://support.atlassian.com/jira-product-discovery/docs/change-your-display-mode-in-jira-product-discovery-and-sync-across-other [cuplikan]
- https://support.atlassian.com/confluence-cloud/docs/create-edit-and-publish-a-page/ [resmi]
- https://support.atlassian.com/confluence-cloud/docs/get-to-know-the-new-and-simplified-content-layout/ [resmi]
- https://support.atlassian.com/confluence-cloud/docs/comment-on-pages-and-blog-posts/ [resmi]
- https://support.atlassian.com/confluence-cloud/docs/apply-a-theme-to-a-site/ [resmi]
- https://support.atlassian.com/trello/docs/adding-a-member-to-a-card/ [resmi]
- https://support.atlassian.com/trello/docs/using-custom-fields/ [resmi]
- https://support.atlassian.com/trello/docs/adding-labels-to-cards/ [resmi]
- https://support.atlassian.com/trello/docs/adding-dates-to-cards/ [resmi]
- https://support.atlassian.com/trello/docs/new-card-back/ [resmi]
- https://support.atlassian.com/trello/docs/my-work/ [resmi]
- https://trello.com/shortcuts [resmi]
- https://trello.com/en-US/guide/integrate-apps [cuplikan]
- https://www.atlassian.com/blog/trello/introducing-trello-dark-mode [resmi]
- https://support.atlassian.com/bitbucket-cloud/docs/change-your-theme/ [resmi]
- https://atlassian.design/components/avatar-group/usage [resmi]
- https://atlassian.design/components/pragmatic-drag-and-drop/design-guidelines [resmi]
- https://atlassian.design/foundations/content/date-time [resmi]

### Linear

- https://linear.app/docs/assigning-issues [resmi]
- https://linear.app/docs/notifications [resmi]
- https://linear.app/docs/board-layout [resmi]
- https://linear.app/docs/display-options [resmi]
- https://linear.app/docs/my-issues [resmi]
- https://linear.app/docs/comment-on-issues [resmi]
- https://linear.app/docs/creating-issues [resmi]
- https://linear.app/changelog/2026-07-23-agent-assisted-editing [resmi]
- https://linear.app/docs/account-preferences [resmi]

### ClickUp

- https://help.clickup.com/hc/en-us/articles/6309029762583-Multiple-Assignees [resmi]
- https://help.clickup.com/hc/en-us/articles/6309004688663-Add-and-remove-task-followers [resmi]
- https://help.clickup.com/hc/en-us/articles/6328033402007-Use-ClickUp-for-design-reviews [resmi]
- https://help.clickup.com/hc/en-us/articles/40674788220311-Set-up-a-Kanban-board-for-task-tracking [resmi]
- https://help.clickup.com/hc/en-us/articles/8352728309271-Use-subgroups-in-Board-view [resmi]
- https://help.clickup.com/hc/en-us/articles/6304619369623-Work-in-Progress-Limits [resmi]
- https://help.clickup.com/hc/en-us/articles/6329880717719-Intro-to-views [resmi]
- https://help.clickup.com/hc/en-us/articles/7255343771287-Use-Board-view-on-mobile [resmi]
- https://help.clickup.com/hc/en-us/articles/18947060934423-Use-the-My-Work-card [resmi]
- https://help.clickup.com/hc/en-us/articles/29723182607127-Task-activity-and-comments [cuplikan]
- https://help.clickup.com/hc/en-us/articles/6309890818071-Intro-to-task-IDs [cuplikan]
- https://help.clickup.com/hc/en-us/articles/34908401465111-Task-settings-menu [cuplikan]
- https://help.clickup.com/hc/en-us/articles/6309134405655-Dark-Mode [cuplikan]

### monday.com

- https://support.monday.com/hc/en-us/articles/360002281539-The-People-Column [resmi]
- https://support.monday.com/hc/en-us/articles/40923130555922-Human-in-the-loop-workflow-block-get-approvals-by-email [resmi]
- https://support.monday.com/hc/en-us/articles/360000661379-The-Kanban-View [resmi]
- https://support.monday.com/hc/en-us/articles/360019300579-My-Work [resmi]
- https://support.monday.com/hc/en-us/articles/115005310745-The-Activity-Log [cuplikan]
- https://support.monday.com/hc/en-us/articles/360001263345-The-Item-ID-Column [cuplikan]
- https://support.monday.com/hc/en-us/articles/360017414139-monday-com-display-themes-light-dark-and-night-mode [cuplikan]

### Microsoft

- https://support.microsoft.com/en-us/planner/assign-people-to-tasks [resmi]
- https://support.microsoft.com/en-us/teams/shifts/create-an-approval [resmi]
- https://learn.microsoft.com/en-us/power-automate/get-started-approvals [resmi]
- https://support.microsoft.com/en-gb/teams/shifts/set-requirements-for-task-completion-in-a-task-list [resmi]
- https://support.microsoft.com/en-us/planner/teams/manage-your-team-s-plans-with-planner-in-teams [resmi]
- https://techcommunity.microsoft.com/blog/plannerblog/new-and-improved-board-view-in-my-tasks-and-my-day/4372396 [resmi, blog vendor]
- https://support.microsoft.com/en-us/office/collab-files/what-is-autosave [resmi]
- https://support.microsoft.com/en-us/office/collab-files/restore-a-previous-version-of-a-file-without-unwanted-changes [cuplikan]
- https://fluent2.microsoft.design/components/web/react/core/avatargroup/usage [resmi]
- https://learn.microsoft.com/en-us/style-guide/a-z-word-list-term-collections/term-collections/date-time-terms [resmi]
- https://learn.microsoft.com/en-us/viva/goals/goals-retirement-faq [resmi]
- https://learn.microsoft.com/en-us/viva/goals/track-okr-progress-status [resmi]
- https://learn.microsoft.com/en-us/viva/goals/check-in-reminders [resmi]

### Google

- https://support.google.com/docs/answer/7068618 [resmi]
- https://support.google.com/a/users/answer/9308871?hl=en [resmi]
- https://support.google.com/a/users/answer/9300311 [resmi]
- https://support.google.com/docs/answer/49114?hl=en&co=GENIE.Platform%3DDesktop [resmi]
- https://support.google.com/docs/answer/190843 [resmi]
- https://support.google.com/docs/answer/10381817?hl=en [resmi]
- https://support.google.com/docs/answer/99753?hl=en&co=GENIE.Platform%3DDesktop [resmi]
- https://support.google.com/docs/answer/179738?hl=en&co=GENIE.Platform%3DDesktop [resmi]
- https://workspaceupdates.googleblog.com/2024/04/dark-mode-now-available-in-google-drive.html [resmi, blog vendor]
- https://developers.google.com/style/dates-times [resmi]
- https://developer.android.com/design/ui/wear/guides/components/expandable-item [resmi]
- https://m1.material.io/patterns/data-formats.html [resmi, arsip Material 1]
- https://raw.githubusercontent.com/chromium/chromium/main/components/strings/components_strings_id.xtb [resmi, kode sumber]
- https://raw.githubusercontent.com/chromium/chromium/main/chrome/app/resources/generated_resources_id.xtb [resmi, kode sumber]

### Notion

- https://www.notion.com/help/create-your-first-page [resmi]
- https://www.notion.com/help/duplicate-delete-and-restore-content [resmi]
- https://www.notion.com/help/sharing-and-permissions [resmi]
- https://www.notion.com/help/customize-and-style-your-content [resmi]
- https://www.notion.com/help/comments-mentions-and-reminders [resmi]
- https://www.notion.com/help/account-settings [resmi]

### GitHub, Slack, dan design system lain

- https://github.com/github/relative-time-element [resmi, kode sumber]
- https://primer.style/product/components/relative-time/guidelines [resmi]
- https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-user-account-settings/managing-your-theme-settings [resmi]
- https://slack.com/help/articles/360019434914-Use-dark-mode-in-Slack [resmi]
- https://carbondesignsystem.com/patterns/overflow-content/ [resmi]
- https://design-system.service.gov.uk/components/details/ [resmi]
- https://design-system.service.gov.uk/components/accordion/ [resmi]
- https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/style-guides/a-to-z-style-guide/ [resmi]
- https://www.sap.com/design-system/fiori-design-web/v1-142/foundations/best-practices/ui-elements/formatting/formatting-dates [cuplikan]
- https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html [resmi, standar]
- https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/ [resmi, standar]

### Aplikasi OKR/KPI

- https://help.lattice.com/hc/en-us/articles/4419886422039 [resmi]
- https://help.lattice.com/hc/en-us/articles/1500001282601 [resmi]
- https://help.lattice.com/en-us/articles/15179356-update-goal-progress-increment-vs-total [resmi]
- https://help.lattice.com/hc/en-us/articles/4409572697239-Lattice-Supported-Languages [resmi]
- https://success.15five.com/hc/en-us/articles/50988672353179 [resmi]
- https://support.perdoo.com/en/articles/4640875-goal-statuses [resmi]
- https://support.perdoo.com/en/articles/2298599-add-kpis-for-a-team [resmi]
- https://support.perdoo.com/en/articles/3931667-progress-reports [resmi]
- https://apps.apple.com/us/app/weekdone/id668008030 [resmi, listing vendor]

### Regulasi dan dokumen Indonesia

- https://peraturan.bpk.go.id/Details/132771/permen-pan-rb-no-53-tahun-2014 [resmi]
- https://www.peraturan.go.id/files/bn155-2022.pdf [resmi]
- https://peraturan.bpk.go.id/Download/174869/PER-11-MBU-11-2020.pdf [resmi; status berlaku belum diperiksa]
- https://www.bkn.go.id/wp-content/uploads/2021/09/Laporan-Kinerja-Pengawasan-dan-Pengendalian-Tahun-2024.pdf [resmi]
- https://www.bankmandiri.co.id/documents/38268824/0/Penilaian+Kinerja+Direksi+-+2025+%28Bahasa%29.pdf/517f17f6-ef9e-c1c8-3454-97daa4290f2c?t=1795480883987 [resmi]
- https://kbbi.kemendikdasmen.go.id/entri/capaian [resmi]
- https://kbbi.kemendikdasmen.go.id/entri/realisasi [resmi]
- https://kbbi.kemendikdasmen.go.id/entri/pencapaian [resmi]
