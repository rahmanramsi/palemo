# Halaman detail web

Referensi ini memuat bingkai halaman detail `src/shared/detail` di `v2/web`: `DetailPage`,
`DetailSummary`, dan aturan header, bar bawah, kolom, dan state. Katalog ekspor ada di
[Komponen bersama web](web-shared-components.md).

Pedoman: [Halaman detail](../design/detail-pages.md#halaman-detail),
[Satu header detail](../design/detail-pages.md#satu-header-detail) sampai
[Semua detail memakai `DetailPage`](../design/detail-pages-data-and-navigation.md#semua-detail-memakai-detailpage).

Setiap route detail merender `DetailPage` (`detail/detail-page.tsx`), kecuali Detail task dan halaman
Divisi yang punya bingkai sendiri; sheet memakai `DetailSummary`.
Tidak ada fitur yang membangun header, grid, skeleton, atau state tidak ditemukan sendiri.

```tsx
const query = useProject(projectId);
if (query.data) return <ProjectView project={query.data} />;
return (
  <DetailFallback                       // skeleton, retryable error, or "<Object> not available"
    query={query}
    validId={isRecordId(projectId)}     // malformed id → not available, no request needed
    objectName={t`Project`}
    errorTitle={t`Project couldn’t be loaded`}
    unavailable={{ title: t`Project not available`, list: { label: t`Go to Projects`, link: { to: "/projects" } } }}
  />
);

// ProjectView
<DetailPage
  title={project.name}                  // <h1 id=PAGE_HEADING_ID>, last breadcrumb item (sr-only)
  module={t`Projects`}                  // document.title "<name> – Projects – Palemo" (UX "Judul dokumen")
  crumbs={[{ label: t`Projects`, link: { to: "/projects" } }]}   // hierarchy, not history (UX "Breadcrumb di desktop, tautan induk di ponsel")
  navArea="/projects"                   // only when no nav entry matches the URL (e.g. /tasks/…)
  status={<ProjectStatusBadge … />}
  meta={<DivisionName … />}             // division, "Created by <name>" label + value, no colon (DetailOwner) next to the status
  primaryAction={canEdit ? <Button>{t`Edit`}</Button> : null}       // the ONE filled action
  overflowActions={[{ id: "delete", label: t`Delete project`, icon: Trash2Icon, destructive: true,
    disabledReason: hasTasks ? t`Only a project without tasks can be deleted.` : undefined,
    onSelect: () => confirm("delete") }]}                             // "More" menu (UX "Satu header detail")
  banner={cancelled ? <DetailBanner>{…who, when}</DetailBanner> : null}  // one banner (UX "Ditutup, diarsipkan, atau hanya lihat")
  facts={[{ label: t`Dates`, value: <DateRange … /> }, start ? {…} : null]}  // ≤ 5 (factLimits), <dl> (UX "Ringkasan fakta kunci"); null = empty, folded away
  sectionNav={<DivisionSectionNav … />} // sibling pages of one object (UX "Halaman saudara satu objek"), under the header;
                                        // every section nav is <SectionNav>/<SectionNavLink>
                                        // (shared/components/section-nav.tsx, includeSearch: false)
  childList={<ProjectTasksSection … />} // the main child list: first in the main column (UX "Urutan bagian menurut frekuensi")
  main={<><ProjectDescription … /><RecordActivitySlot type="project" id={id} /></>}
  asideTop={<TimeCard … />}             // optional quick panel: top of aside from lg; after main below lg (UX "Panel pendukung di bawah konten utama")
  aside={<ProjectPeopleSection … />}    // lg: 2/3 + 1/3 (min 20rem); below lg after main (UX "Satu kolom, panel samping di bawah")
>
  {dialogs}                             // lazy overlays of the page
</DetailPage>
```

`DetailRecordId` memakai `shortRecordId`: ekor acak UUID ("…6f5d1c2a"), juga untuk ID audit.
`DetailOwner` menampilkan pasangan "Created by" dari `created_by_user` dan dihilangkan bila null.
`DetailHeaderSkeleton` menerima `actions` (menyediakan tempat aksi header dari petunjuk `/me`) dan
`metaLinesOnPhone`.

## Header, aksi, dan fakta

- **Breadcrumb dan induk**: mulai `lg` tampil breadcrumb (`nav aria-label="Breadcrumb"`, item saat
  ini `aria-current="page"` dan `sr-only`, karena judulnya ada tepat di bawah). Di bawah `lg` tampil satu tautan "← <parent>" (crumb terakhir).
  Tidak pernah keduanya. Pedoman:
  [Breadcrumb di desktop, tautan induk di ponsel](../design/detail-pages-data-and-navigation.md#breadcrumb-di-desktop-tautan-induk-di-ponsel).
- **Aksi**: tampilkan hanya yang diizinkan `permissions` di respons, apa pun route asalnya. Aksi
  yang tidak pernah dimiliki Role dihilangkan. Aksi yang diblokir state masuk ke "More" sebagai
  nonaktif dengan `disabledReason`, yang tampil di bawah labelnya dan terbaca di layar sentuh. Aksi
  destruktif membuka `ConfirmDialog` dengan "<Verb> <object>" + "Cancel". Pedoman:
  [Aksi dari `permissions` di respons](../design/detail-pages-data-and-navigation.md#aksi-dari-permissions-di-respons) dan
  [Konfirmasi destruktif menyebut aksi dan objek](../design/ui-messages.md#konfirmasi-destruktif-menyebut-aksi-dan-objek).
- **Fakta**: strip `<dl>` di bawah header, paling banyak 5 pasangan menurut prioritas. Ponsel
  menampilkan 3 pertama; sisanya di balik "Show details".
  Jangan ulangi status header di sana. Pedoman:
  [Ringkasan fakta kunci](../design/detail-pages.md#ringkasan-fakta-kunci).
- **Item menu bercentang**: `DetailAction.checked` membuat item "More" menjadi `menuitemcheckbox` dan
  menu tetap terbuka setelah dipilih, mis. "Requires review".
- **Setiap fakta sekali**: satu nilai muncul di satu tempat (meta header, fakta, atau bagian). Kata
  nilai kosong adalah "Not set". Fakta memakai `DueDate stacked`: baris tanggal dan baris konteks,
  tanpa "·". Pedoman:
  [Pakai glosarium di semua tempat](../design/glossary.md#pakai-glosarium-di-semua-tempat).
- **Judul tab halaman record**: bingkai detail memasang "<name> – <module> – Palemo". Halaman edit
  dan halaman lain tentang satu record memanggil `useRecordPageDocumentTitle(name, t`Edit`, module)`
  → "<name> – Edit – Projects – Palemo" (ringkasan divisi: "<division> – Overview – Palemo").
  Pedoman: [Judul dokumen](../design/detail-pages-data-and-navigation.md#judul-dokumen).
- **Sorotan navigasi**: `navArea` menandai tautan shell ke href itu sebagai halaman saat ini selama
  detail terpasang, tanpa kode di entry chunk. Pedoman:
  [Sidebar dua level dan breadcrumb di level ketiga](../design/navigation.md#sidebar-dua-level-dan-breadcrumb-di-level-ketiga).

## Bar bawah

Pedoman: [Aksi utama dalam jangkauan jempol](../design/detail-pages-data-and-navigation.md#aksi-utama-dalam-jangkauan-jempol).

Hanya Detail task yang punya bar bawah: `TaskBottomBar` di `features/tasks/detail/task-frame.tsx`,
berisi kotak komentar atau, bagi yang boleh memutuskan review yang menunggu, tombol keputusan.
`DetailPage` tidak punya bar bawah.

- **Tinggi bar**: `useDetailBarHeight` menjaga `--detail-bar-h` sama dengan tinggi bar yang terukur.
  `--sticky-footer-h` (scroll padding) memakainya.
- **Bar tidak menutupi field yang difokus**: bar membawa `data-detail-bar`. base.css
  menambahkan tingginya ke `scroll-padding-block-end` (`--sticky-footer-h`), dan
  `useKeepFocusAboveBar` menggulir field yang difokus atau membesar (dan keyboard ponsel yang
  terbuka) tepat di atas bar.

## Edit dan error aksi

Pedoman: [Model edit sesuai ukuran](../design/detail-pages.md#model-edit-sesuai-ukuran).

- **Edit di tempat**: mode edit mempertahankan bentuk bagian. Contoh: bobot KPI menjadi field di
  setiap baris atau kartu KPI (`useWeightEditor` → `input(kpi)`), dengan total + Cancel / Save di bar
  yang menempel di bawah (`data-sticky-footer` untuk scroll padding). Tidak pernah editor terpisah
  yang menyembunyikan nilai.
- **Edit langsung (Task)**: `features/tasks/inline`. Setiap kontrol memakai versi task saat dibuka, dan
  `useDirectSave` menjalankan satu simpan per task pada satu waktu, termasuk urungkan. `412` pada
  pilihan menampilkan toast dengan "Reload"; pada judul dan deskripsi, `saveText` mengirim ulang paling
  banyak 3 kali bila teks itu tidak diubah orang lain. Field terkunci memakai `LockedValue`.
  Tidak ada `?edit=`; tautan lama membuka task tanpa dialog.
- **Edit record lain**: tidak ada form di dalam mode lihat. Field record diedit di `ResponsiveDialog`
  yang dibuka dari "More" atau dari "Edit" sebuah bagian (visi dan misi
  divisi: `?about=vision`). Urutan footer dialog: Cancel, lalu Save yang bernama; dialog visi dan misi
  memakai "Save" saja.
- **Error aksi satu klik**: `useActionErrorToast()` (`shared/async/action-error-toast`) →
  `(error, reload)`. `412` mendapat "This changed since you opened it." + "Reload" (tanpa
  menyalahkan, satu kalimat); error lain mendapat pesan problem-nya. Klik cepat pada satu baris
  dikirim berurutan dengan versi terbaru yang diketahui, jadi user tidak pernah
  berkonflik dengan dirinya sendiri. Pedoman:
  [Konflik versi selalu terlihat](../design/detail-pages.md#konflik-versi-selalu-terlihat) dan
  [Kegagalan disebut spesifik, penyebab tidak dikarang](../design/ui-messages.md#kegagalan-disebut-spesifik-penyebab-tidak-dikarang).

## Isi kolom

- **Daftar anak**: daftar KPI atau Task masuk ke `childList`, pertama di kolom utama di samping
  aside, sehingga pekerjaan harian dimulai tepat di bawah fakta. Pedoman:
  [Isi utama dan panel metadata](../design/detail-pages.md#isi-utama-dan-panel-metadata),
  [Urutan bagian menurut frekuensi](../design/detail-pages.md#urutan-bagian-menurut-frekuensi),
  [Daftar anak dibatasi](../design/detail-pages-data-and-navigation.md#daftar-anak-dibatasi).
- **Tabel daftar anak**: `DataTable`-nya memakai `cardsBelow="container"`: kartu selama
  kontainernya lebih sempit dari 48rem (kolom 2/3 pada 1280), tabel bila ada ruang. Tidak pernah
  scroll ke samping.
- **Batas baris**: tampilkan 10 baris dan "View all (n)". Project: `?tasks=all` membuka pencarian +
  pager di tempat. Objective: `?kpis=all`.
- **Lebar tabel**: tabel wajib muat di kolomnya pada 1280 px. Beri `width` pada setiap kolom kecuali
  nama (layout tetap). Lipat nilai sekunder ke baris kedua sel nama (KPI: direction · weight · PIC)
  dan pasangkan nilai terkait dalam satu sel (KPI Target dengan "From <start>"), bukan menambah
  kolom. Nama mendapat `minWidth`.
- **Teks panjang**: nama dan teks bebas di sel, fakta, dan kartu memakai `[overflow-wrap:anywhere]`
  atau `truncate` + `title`. Setiap leluhur flex/grid butuh `min-w-0`, dan grid kartu butuh dasar
  `grid-cols-1` (= `minmax(0,1fr)`). Tanpa itu satu kata panjang melebarkan halaman. Pedoman:
  [Satu kolom, panel samping di bawah](../design/detail-pages-data-and-navigation.md#satu-kolom-panel-samping-di-bawah).
- **Sel tabel sempit**: sel tidak pernah meluber ke kolom berikutnya. `ProgressBar stacked` (nilai
  di atas bar selebar penuh) untuk kolom ≤ 7rem; bar inline menyusut sebelum nilainya. Pasangan
  angka ("3 of 8") tetap satu baris dan kolomnya diukur untuk locale terpanjang; rentang tanggal
  dibungkus (seimbang). Daftar berdampingan hanya bila setiap tabel tetap muat; ringkasan divisi
  menumpuk keempat daftarnya.
- **Bagian**: `DetailSection id title action card?` (h2 + aksi di baris judul; `card` untuk panel
  aside). Tombol Save tidak pernah ada di aside; edit data aside di `ResponsiveDialog`.
- **Panel cepat**: `asideTop` tampil di atas aside mulai `lg` dan setelah `main` di bawah `lg`.
  Pedoman:
  [Panel pendukung di bawah konten utama](../design/navigation-pages-and-settings.md#panel-pendukung-di-bawah-konten-utama).
- **Activity**: hanya histori yang dimiliki API. Task: histori review. Project,
  Objective, dan Task: `RecordActivitySlot` (`features/audit/record-activity-slot.tsx`) menampilkan
  jejak audit record hanya untuk pemanggil dengan `view_audit`. Urutannya terbaru dulu, pengulangan
  digabung, halaman cursor "Show older activity", chunk dimuat saat digulir mendekat, dengan error
  dan retry sendiri. Pemanggil lain dan jejak kosong tidak mendapat bagian, bukan "No activity".
  Pedoman: [Riwayat dan aktivitas dalam satu aliran](../design/detail-pages-data-and-navigation.md#riwayat-dan-aktivitas-dalam-satu-aliran),
  [Bagian bawah dimuat saat terlihat](../design/detail-pages-data-and-navigation.md#bagian-bawah-dimuat-saat-terlihat).

## State dan sheet

- **State**: `DetailSkeleton` punya slot dan ukuran yang sama (crumb, judul, baris status, fakta,
  main + aside). `DetailHeaderSkeleton crumb meta facts` adalah header-nya saja, untuk bingkai yang
  merender body selama record dimuat.
- **Tidak tersedia**: `DetailUnavailable` adalah satu halaman untuk 404/403/400/422/id rusak, tanpa
  status code, ID request, ikon merah, atau breadcrumb. Tautannya ke daftar yang diberikan hanya bila
  Role punya daftar itu di navigasinya; selain itu ke beranda Role (admin: Organization). Path tak
  dikenal di dalam aplikasi: `routes/_app/$.tsx` menampilkan "Page not available" di shell. Pedoman:
  [Tidak ditemukan dan tanpa akses tampil sama](../design/detail-pages-data-and-navigation.md#tidak-ditemukan-dan-tanpa-akses-tampil-sama).
- **Sheet**: `<DetailSummary status facts>{sections}</DetailSummary>` di dalam `SideSheet` /
  `ResponsiveDialog`. Judul overlay menyebut record; tanpa breadcrumb atau `<h1>` kedua.
- **Mulai aplikasi**: `index.html` punya skeleton shell statis (`#boot-shell`, diberi gaya di
  base.css, ditampilkan oleh `data-boot` dari theme-init.js) selama JS dan `GET /me` dimuat.
  Pedoman: [Memuat tanpa layout shift](../design/detail-pages-data-and-navigation.md#memuat-tanpa-layout-shift).

## Objek dengan halaman saudara

Pedoman: [Halaman saudara satu objek](../design/navigation-pages-and-settings.md#halaman-saudara-satu-objek).

Objectives (`/division`), KPIs (`/division/kpis`), Members (`/division/members`), dan Teams
(`/org/divisions/$id`) merender `DivisionFrame` (`features/objectives/components/division-header.tsx`),
bukan `DetailPage`. Bingkai itu berisi:

- Bar atas 48 px: tautan ke level di atasnya (bila ada), `<h1>` nama divisi, "Year" (`?year=`, berlaku di
  semua tab), tombol panel, dan `DetailOverflowMenu` dengan "Activity", "Change task number prefix",
  "Import from Excel", dan "Export Excel" sesuai izin.
- `DivisionSectionNav`: tab dengan jumlah. Jumlah objective dan KPI adalah penjumlahan `objective_count`
  dan `kpi_count` dari `GET /divisions/{id}/mission-summary?year=`; anggota dan tim dari
  `Division.member_count` dan `Division.team_count`.
- Panel "About division" (`DivisionAbout`: visi dan supervisor) lewat `useSidePanel` dan `SidePanel`
  (`shared/detail`), yang juga dipakai Detail task. Panel muat mulai lebar bingkai 800 px, dan
  terbuka/tertutupnya disimpan per browser. Bila tidak muat, "About division" ada di menu dan membuka
  `PanelSheet` (`?about=division`).
- `DivisionStatementDialog` untuk `?about=vision|mission` dan `?editMission=`. Dialog dimiliki bingkai,
  jadi simpan tetap di halaman. Nama divisi diubah dari daftar divisi di Organisasi.
- `ArchivedRow` di atas konten untuk divisi terarsip: status dan "Restore" bila boleh.
- `?division=` yang tidak dikenal atau terlarang menampilkan `DetailUnavailable` "Division not
  available".

Selama divisi dimuat, bingkai yang sama tampil dengan skeleton di tempat nama dan panel, sehingga daftar
dimuat paralel dan tidak ada yang bergeser.

Setelah objective atau KPI dibuat dari daftar, `divisionListAdded` di state riwayat
(`features/objectives/list-return.ts`) membawa ID-nya ke `/division`. `useAddedRow` membuka objective itu,
menggulir ke barisnya, memfokuskan tautannya, lalu menghapus state itu.

## Route yang memakai bingkai

- `DetailPage`: `projects/$projectId`, `objectives/$objectiveId`, dan `knowledge/$id`.
- `DivisionFrame`: `org/divisions/$divisionId` dan halaman saudara divisi lainnya.
- `reviews/$reviewId` tidak punya halaman: `ReviewRedirect` memuat review lalu mengalihkan ke
  `tasks/$taskId` dengan `from` yang sama. `DetailFallback` tampil bila review tidak tersedia.
- `DetailSummary`: sheet event audit dan sheet tim divisi (tampilan baca saja).
- KPI tidak punya route detail. KPI adalah bagian Objective-nya (`/objectives/<id>#kpi-<kpi id>`),
  dengan route edit `objectives/$objectiveId/kpis/$kpiId/edit`.
- User tidak punya sheet detail (daftar + dialog aksi saja).
