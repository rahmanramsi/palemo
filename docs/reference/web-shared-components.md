# Komponen bersama web

Referensi ini memuat katalog ekspor `src/shared` di `web` serta cara memakai picker, input,
tampilan nilai, Markdown, izin, dan zona waktu. Pola daftar, form, overlay, dan state async ada di
[Pola bersama web](web-shared-patterns.md). Bingkai halaman detail ada di
[Halaman detail web](web-detail-pages.md).

## Katalog per folder

| Folder | Ekspor |
|---|---|
| `lib/search.ts` | Skema pencarian Zod-mini: `listSearchSchema`, `listSearchMiddlewares`, `cursorPagination`, `optionalEnum`, `optionalText`, `searchQuery`, `isoDate`, `uuid`, `isPageSize` |
| `lib/safe-markdown.tsx` | `SafeMarkdown` (react-markdown + GFM, tanpa HTML mentah, allowlist URL). Impor hanya lewat `lib/lazy-safe-markdown.tsx` (`LazySafeMarkdown`, `preloadSafeMarkdown`) |
| `lib/lazy.ts` | `lazyWithRetry` (satu-satunya loader lazy tingkat komponen) dengan `.preload()` |
| `lib/permissions.ts` | Hanya untuk tampilan: `usePermissions`, `canEdit(resource)` (tanpa helper Role; pakai flag kontrak) |
| `lib/org-date.ts` | Kalender Organisasi: `useOrgTimeZone` (`/me.tenant.timezone`), `todayInZone`, `daysBetween`, `dayStartInZone`, `addDays` |
| `lib/format.ts` | `useFormat()` → `number`, `percent`, `date`, `dateTime`, `time`, `timestampDate`, `timestampDay`, `weekday`, `dayLabel`, `relative`, `moment` (waktu ringkas untuk baris) |
| `data-table/` | `DataTable`, `ListSearchBox` (`hint` untuk sintaks query), `CursorPagination`, `SortableHeader`, `useListSearch`, `useInvalidCursorReset`, `LoadMoreButton` + `nextCursorParam`/`flattenPages`, `ListToolbar` (pencarian, satu tombol **Filter**, chip aktif), `FilterButton` (popover filter dengan jumlah aktif), `FilterBar` (filter sebaris mulai 1024 px, tombol **Filter** dengan dialog di bawahnya) |
| `list-reader/` | `ListReader`, `ListRow`, `ListRowLink`, `RowAvatar`, `RowIcon`, `ReaderHeader`, `ReaderBody`, `ReaderTitle`, `ReaderPending`, `ReaderError`: [Daftar dan bidang baca](web-shared-patterns.md#daftar-dan-bidang-baca) |
| `forms/` | `FormField`, `FieldErrorMessage`, `namedFieldErrorText`, `Textarea size="sm"\|"md"`, `RequiredMark`, `RequiredNote`, `ApiForm`, `SubmitButton`, `FormActions` + `CancelLink`, `FormErrorAlert`, `useApiFormErrors`, `apiFormOptions`, `useIdempotentAction`, `useIdempotencyKey`, `useReportControlError`, `NumberInput` + `parseDecimal`/`decimalToText`, `SelectField`, `SelectControl` / `SearchableSelectControl` |
| `editor/` | `MarkdownEditor` (`variant`: `full`, `compact`) dengan `preloadMarkdownEditor` dan `markdownEditorReady` dari `markdown-editor`; `isBlankMarkdown` dan `markdownLength` dari `markdown-content`. `onFiles` menerima berkas yang ditempel atau dijatuhkan di editor, lalu pemakainya mengunggahnya sebagai lampiran. Tiptap hanya dimuat lazy. Pedoman: [Teks panjang memakai satu editor](../design/fields-and-pickers.md#teks-panjang-memakai-satu-editor) |
| `pickers/` | `DateField`, `PeoplePicker`, `LazyPeoplePicker`, `DivisionSelectControl`/`DivisionSelectField` (pencarian server, flag `permission` opsional), `RemoteSelectControl` + `useRemoteSearch`, `ComboboxDrawer`, `OptionLabel`, `ChipsDrawer`, `OptionMultiPicker`, `sameIds`. Daftar pilihan langsung tersimpan: `ListPopup`/`ListPopupStatus` (`list-popup`), `PeopleListPopup` (`people-list-popup`), `DateFieldPopup` (`date-field-popup`) |
| `lookups/` | `useDivisionLookup` (+ `divisionNames`, `divisionsWhere`), `DivisionLookupError`, `useTeamLookup`: masing-masing satu request di cache untuk LABEL. `useDivisionSearch`/`useTeamSearch`: pencarian picker (`q` + `limit`) |
| `display/` | `StatusBadge` (tone + ikon + teks), `LateBadge`, `ProgressBar` (bar + % yang terlihat), `TaskParent` (`task-parent`: ikon + nama KPI atau project; tidak merender apa pun tanpa induk), `PersonTime` (orang dan waktu dalam satu baris; `avatar` untuk avatar saja), `TaskStatusIcon`, `TaskPriorityIcon`, `PersonInitials`, `DivisionTile` |
| `overlays/` | Ringan: `useOverlayParam`, `useMountAfterFirstOpen`, `useOpening`, `useMediaQuery`/`MD_QUERY`, `useIsMobile`. Dimuat lazy: `ResponsiveDialog`, `SideSheet`, `ConfirmDialog`, `DiscardChangesGuard`, `UnsavedTextGuard` (satu konfirmasi untuk semua teks yang belum disimpan di satu halaman), `OverlayBody`/`OverlayFooter` |
| `tasks/` | Satu dialog "New task" (`create-task-dialog`, dimuat lazy) untuk induk mandiri, Project, dan KPI (tipe `TaskParent` ringan), skemanya, dan `useCreateTask`; `task-parent-popup` memilih **Bagian dari** (tanpa induk, project, atau KPI) |
| `async/` | `EmptyState`, `ErrorState`, `RequestIdCopy`, `SkeletonText`/`SkeletonBlock`/`SkeletonCards`, `LoadingStatus`, `useActionErrorToast` (`action-error-toast`) |
| `components/` | `PageFrame` (bar, tab, isi, panel; `width`: `full`, `form`, `column`, `task`), `barActionClass` + `BarActionLabel`, `cardClass`, `SettingsCard`, `ViewToggle`, `PageHeaderLead` (tempat kontrol shell di awal bar halaman) |
| `detail/` | `DetailSection`, `DetailFacts`, `DetailBanner`, `DetailFallback`/`DetailSkeleton`/`DetailUnavailable`, `DetailSummary`, `DetailOverflowMenu`, `SidePanel`/`SidePanelToggle` + `useSidePanel`, `isRecordId`, `isUnavailableError` |

Rincian komponen picker:

- `ComboboxDrawer`: Drawer ponsel untuk setiap combobox tunggal yang panjang. Mendukung pencarian
  server, atau `clientFilter` + `limit` untuk daftar yang sudah dimuat. Tanpa `clearText` berarti
  wajib. Pedoman:
  [Popover di desktop, drawer di ponsel](../design/fields-and-pickers.md#popover-di-desktop-drawer-di-ponsel).
- `OptionLabel`: satu layout opsi. Label tidak pernah dipotong, teks sekunder redup di barisnya
  sendiri, paling banyak dua baris.
- `ChipsDrawer`: Drawer ponsel untuk combobox chip multi-pilih, dipakai `PeoplePicker multiple` dan
  `OptionMultiPicker`.

## Picker dan lookup

### PeoplePicker

Dipakai untuk Penanggung jawab KPI, orang di Project, PIC Task, anggota tim, dan supervisor.

Sumber datanya `GET /people`: user aktif di tenant pemanggil yang boleh dibaca pemanggil. Pencarian
server memakai debounce 300 ms, request hanya selama terbuka, request yang tergantikan dibatalkan
(signal React Query), dan 20 saran (persempit dengan mengetik). Nilainya objek `UserSummary` agar
chip tetap menyimpan nama.

```tsx
// Inside a lazy chunk (dialog, sheet, lazy route component): import directly.
import { PeoplePicker } from "@/shared/pickers/people-picker";
// In eagerly loaded page code: the lazy wrapper (same props, same-size placeholder).
import { LazyPeoplePicker } from "@/shared/pickers/lazy-people-picker";

// Single (assignee / PIC) inside FormField: label/required/error come from FormField.
<form.Field name="assignee">
  {(field) => (
    <FormField field={field} label={t`PIC`} required>
      {(control) => (
        <PeoplePicker control={control} value={field.state.value}
          onValueChange={field.handleChange} onBlur={field.handleBlur}
          filters={{ division_id: divisionId }} />
      )}
    </FormField>
  )}
</form.Field>
// Send `assignee?.id ?? null` (the request wants ids).

// Multi (project people, team members) with its own label:
<PeoplePicker multiple label={t`Members`} description={t`Up to 500.`}
  value={people} onValueChange={setPeople} filters={{ role: "supervisor" }} />
```

- `filters`: `role` dan `division_id` (param query `/people`). Tidak ada param `status`; `/people`
  hanya mengembalikan user aktif.
- Opsi menampilkan divisi orang itu.
- Pemeriksaan perubahan untuk picker multi: `sameIds(draft, saved)`.
- Error `422` pada field bergaya `user_ids[3]` tidak dipetakan ke picker. Error itu muncul di daftar
  tak terpetakan `FormErrorAlert`.

### OptionMultiPicker

Combobox chip; `value`/`onValueChange` berupa array id, sesuai bentuk request.

- Divisi dan tim: berikan `search` (state input dan terbuka), lalu jalankan
  `useDivisionSearch`/`useTeamSearch` dengan teks yang sudah di-debounce selama terbuka. Ini pencarian
  server; pedoman: [Combobox mencari di server](../design/fields-and-pickers.md#combobox-mencari-di-server).
- `labels` memberi nama id yang sudah terpilih.
- Daftar tetap yang kecil boleh mengirim semua `options` tanpa `search` (filter klien).
- Teruskan `isLoading`/`error` dari query. Pakai di dalam `FormField` dengan `control`.

### Lookup

`useDivisionLookup()` dan `useTeamLookup({ divisionId })` membaca SATU halaman berisi 100 (maksimum
kontrak) dengan `staleTime` 5 menit dan key yang sama di semua tempat. Semua layar berbagi satu
request untuk LABEL baris dan chip. Mutasi Organisasi meng-invalidate
`getListDivisionsQueryKey()`/`getListTeamsQueryKey()`, yang juga menyegarkan lookup.
`DivisionLookupError` menampilkan error inline dan retry bila lookup gagal.

### Picker yang mencari di server

Picker tidak pernah menampilkan halaman lookup itu. Picker divisi dan tim mencari di
server seperti `PeoplePicker`:

- `filter={null}`, `q` di-debounce 300 ms, dan `limit` 20.
- Query hanya aktif selama terbuka. React Query membatalkan request yang tergantikan.
- Item terpilih tetap ada di `items` dan mempertahankan labelnya.
- Di ponsel picker terbuka di Drawer berjudul label field.

Pedoman: [Combobox mencari di server](../design/fields-and-pickers.md#combobox-mencari-di-server),
[Komponen field dan picker](../design/fields-and-pickers.md#komponen-field-dan-picker), dan
[Popover di desktop, drawer di ponsel](../design/fields-and-pickers.md#popover-di-desktop-drawer-di-ponsel).

```tsx
<DivisionSelectField label={t`Division`} value={divisionId} allLabel={t`All divisions`}
  permission="can_view_dashboard" onValueChange={(division_id) => list.setFilters({ division_id })} />
<FormField choice field={field} label={t`Division`} required>
  {(control) => <DivisionSelectControl {...control} permission="can_create_task" value={v}
    onValueChange={(id) => field.handleChange(id ?? "")} onBlur={field.handleBlur} />}
</FormField>
// Any other server list: own the query, pass its result.
const search = useRemoteSearch(value, knownLabel);
const result = useKnowledgeSearch({ … });
<RemoteSelectControl search={search} value={value} options={…} isFetching={result.isFetching}
  error={result.error} noneText={t`No knowledge found`} triggerLabel={t`Show knowledge`}
  fallbackTitle={t`Add knowledge`} onValueChange={…} />
```

`RemoteSelectControl` + `useRemoteSearch` melayani pilihan tunggal apa pun yang dicari di server
(tim, knowledge). Label pilihan berasal dari lookup di cache atau satu `GET` per id, tidak pernah
dari preload.

## Input

```tsx
// Date (API `format: date`): value "YYYY-MM-DD" or "".
<DateField {...control} value={field.state.value} onValueChange={field.handleChange}
  onBlur={field.handleBlur} min={startDate || undefined} />

// Few fixed choices: Select. Short preloaded lists: `searchable`. Server lists: server pickers.
<SelectField label={t`Status`} value={status} allLabel={t`All statuses`} options={statusOptions}
  onChange={(status) => list.setFilters({ status })} />
<FormField field={field} label={t`Kind`} required>
  {(control) => <SelectControl {...control} value={field.state.value} options={kindOptions}
    onValueChange={(v) => field.handleChange(v ?? "")} onBlur={field.handleBlur} />}
</FormField>

// Decimal: form value is the typed text; parse on submit with the active locale.
<NumberInput {...control} value={field.state.value} onValueChange={field.handleChange}
  onBlur={field.handleBlur} suffix="%" allowNegative={false} />
const { locale } = useFormat();
const target = parseDecimal(locale, value.target); // null → show "required"/"invalid_format"
// Edit forms: initial text = decimalToText(locale, kpi.target).
```

### Pilihan

- Sedikit pilihan tetap: `SelectField` (select berlabel untuk filter daftar di URL) atau
  `SelectControl`.
- Daftar pendek yang sudah dimuat: `searchable` (Combobox dengan filter klien). `numeric` untuk
  tahun.
- Daftar dari server: [picker yang mencari di server](#picker-yang-mencari-di-server).
- `SelectControl` / `SearchableSelectControl` adalah kontrol polos untuk `FormField` dan wiring
  kustom. `loading` menampilkan "…" untuk nilai yang belum ada di `options`; tanpa itu tampil
  "Unknown".
- Tidak ada `<select>` asli, `<datalist>`, atau `type=date/time/month/week/color`. ESLint
  `fieldGuard` menolaknya.

### Angka desimal

Nilai form adalah teks yang diketik, lalu diparse saat submit dengan locale aktif. Suffix bersifat
`aria-hidden`, jadi tulis satuan di label juga (mis. "Weight (%)"). Validasi Zod untuk field angka
berbentuk teks: `.refine(t => parseDecimal(locale, t) !== null, …)`.

### Tanggal dengan `DateField`

`DateField` (`pickers/date-field.tsx`) adalah satu-satunya field tanggal. Nilainya `"YYYY-MM-DD"`
atau `""`, sesuai `format: date` di API. Pedoman:
[Komponen field dan picker](../design/fields-and-pickers.md#komponen-field-dan-picker),
[Tanggal bisa diketik](../design/fields-and-pickers.md#tanggal-bisa-diketik) sampai
[JavaScript awal tidak bertambah](../design/fields-and-pickers.md#javascript-awal-tidak-bertambah).

- **Teks**: diketik dalam urutan bahasa aplikasi (`id` DD/MM/YYYY, `en` MM/DD/YYYY). Pola tampil di
  bawah field dan ditautkan dengan `aria-describedby`. Teks diparse saat blur atau Enter
  (`date-text.ts`, tanpa library tanggal). Enter menyimpan nilai, lalu submit form seperti biasa
  setelah React merender nilai.
- **Teks tidak valid**: teks yang bukan tanggal, atau di luar `min`/`max`, tetap di kotak dengan
  "Enter the date as …" / "Enter a date on or after …". Nilai tidak berubah dan `<form>` di
  sekitarnya tidak bisa submit: penjaga submit native berjalan sebelum `onSubmit` React dan
  memfokuskan field.
- **Slot error**: di dalam `FormField`, error masuk ke slot error field lewat
  `useReportControlError` (`data-invalid` pada Field). Di luar `FormField`, `DateField` menampilkan
  error di bawahnya.
- **Kalender**: tombol kalender (tanggal terpilih ada di `aria-label`-nya) membuka Popover mulai
  `md` dan Drawer bawah di bawahnya (`useIsMobile()`). Judulnya label field yang terlihat, tanpa
  tanda wajib. Fokus kembali ke tombol kalender saat ditutup (`finalFocus`, juga di Drawer).
- **Lazy**: `date-field-popup.tsx` (Popover/Drawer) dan `date-field-calendar.tsx` (react-day-picker,
  date-fns, locale `en-US` + `id`) adalah chunk terpisah. Keduanya di-preload saat input mendapat
  fokus dan saat tombol di-hover atau mendapat fokus. Sampai chunk popup tiba, tombol menampilkan
  spinner berukuran sama dan status untuk pembaca layar. Setelah itu kalender berada di balik
  skeleton seukuran persis (tetap 6 minggu) dan error boundary.
- **Zona waktu**: kalender berjalan di `useOrgTimeZone()` (hari ini = hari ini Organisasi). Nilai
  diubah ke TZDate hanya di dalam chunk kalender dan dibaca kembali sebagai `YYYY-MM-DD` di zona
  itu. Jangan pernah `toISOString()` pada nilai tanggal saja.
- **Lebar**: default `w-full sm:w-48`; `className` mengatur lebar wrapper.

### Tampilan field

Tampilan field (radius `rounded-lg`, `h-9`/`pointer-coarse:h-11`, border, focus ring, invalid,
disabled) hanya berasal dari `src/components/ui`. Jangan pernah memberi `rounded-*` (atau override
tinggi dan border) ke `Input`, `Textarea`, `SelectTrigger`, `ComboboxInput`, `ComboboxChips`,
`InputGroup`, `DateField`, atau `SelectField`; ESLint menolak `rounded`/`rounded-*` di sana. Kartu,
panel, dialog, dan sheet memakai `rounded-xl`; kontrol kecil `rounded-lg`; pill `rounded-full`.
`Textarea size="sm"|"md"` adalah dua tinggi textarea.

Pedoman: [Semua field tampil seragam](../design/fields-and-pickers.md#semua-field-tampil-seragam) dan
[Satu skala radius dari tema](../design/fields-and-pickers.md#satu-skala-radius-dari-tema).

## Tampilan nilai

```tsx
const format = useFormat();
format.percent(project.progress);      // "87.5%" / "87,5%" — the ONE percent format
format.date(task.due_date);            // "Dec 11, 2026" — deadlines are always absolute
{isProjectLate(project) ? <LateBadge /> : null}   // ⏱ Late, beside the name, only when late
<StatusBadge tone="info" icon={…}>{i18n._(taskStatusLabels[s])}</StatusBadge>
<ProgressBar value={project.progress} label={t`Progress`} />   // role=progressbar + visible %
```

- `useFormat()` menyediakan `number`, `percent` (API 0..100), `date` (`YYYY-MM-DD`, tanpa geser
  zona), timestamp di zona Organisasi (`dateTime` dengan `{ seconds, zoneName }`, `time`,
  `timestampDate`, `timestampDay`, `weekday`, `dayLabel`), `relative`, dan `moment`. Objek Intl di-cache per
  locale dan zona. Pedoman:
  [Bahasa, tanggal, dan angka](../design/ui-writing.md#bahasa-tanggal-dan-angka).
- Angka di tabel: kolom `align: "end"` (angka tabular). Di tempat lain, tambahkan
  `font-numeric tabular-nums` pada angka yang berubah atau sejajar. Pedoman:
  [Font dan angka](../design/foundations.md#font-dan-angka).

## Markdown aman

```tsx
import { LazySafeMarkdown, preloadSafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
<LazySafeMarkdown fallbackLines={8}>{task.description}</LazySafeMarkdown>
// Editor preview tab: onPointerEnter/onFocus={preloadSafeMarkdown}
```

- HTML mentah di Markdown dibuang (`skipHtml`), tidak pernah dirender. Tidak ada
  `dangerouslySetInnerHTML` di mana pun; larangan ESLint-nya tanpa pengecualian.
- URL: hanya `http`, `https`, `mailto`, dan relatif. `javascript:`, `data:`, `vbscript:` … menjadi
  teks biasa. Tautan eksternal terbuka di tab baru dengan `rel="noopener noreferrer nofollow ugc"`.
- Gambar hanya dimuat dari path same-origin (CSP `img-src 'self'`), secara lazy, dengan
  `referrerPolicy no-referrer`. URL gambar lain menjadi tautan "Image: alt", jadi tampilan tidak
  pernah memanggil pihak ketiga.
- Heading bergeser satu level (`#` → `<h2>`, di bawah `<h1>` halaman); ubah dengan
  `headingOffset`. Tabel dan blok kode bergulir horizontal di region yang bisa difokus. GFM: tabel,
  task list, coret, autolink, dan catatan kaki.
- Jangan pernah mengimpor `@/shared/lib/safe-markdown` secara statis (react-markdown sekitar 40 kB
  gzip).

## Izin tampilan

```tsx
const canAudit = usePermissions()?.view_audit === true; // /me.permissions flag, no role names
{canEdit(article) ? <Link to="/knowledge/$id/edit" …>{t`Edit`}</Link> : null}
```

`usePermissions` dan `canEdit(resource)` hanya untuk tampilan. Tidak ada helper Role; pakai flag
kontrak. Nilainya false selama `/me` belum diketahui. Layar tetap merender `403`
(`isForbiddenError` → `<Forbidden embedded />`) dan `404` (`isNotFoundError` → "not found", juga
untuk id tenant lain).

## Zona waktu Organisasi

**Aturan: setiap tanggal dan waktu di UI memakai zona waktu Organisasi, tidak pernah zona browser.**

- **Timestamp** (RFC 3339 `*_at`): hanya lewat `useFormat()` (`dateTime`, `time`, `timestampDate`,
  `timestampDay` untuk key pengelompokan, `weekday`, `dayLabel` untuk "today/yesterday"). Hook itu
  membaca `useOrgTimeZone()`. Kode non-komponen memanggil `formatDateTime(locale, ts, timeZone)` dan
  sejenisnya dengan zona eksplisit (`currentOrgTimeZone()`). Jangan pernah `toLocale*String`,
  `new Intl.DateTimeFormat`, `getHours/getDate/getDay`, atau `ts.slice(0, 10)` pada timestamp.
- **Tanggal kalender** (`YYYY-MM-DD`, `format: date`): `format.date()` (diformat dalam UTC, tanpa
  zona). "Today" = `todayInZone()`. Aritmetika hari = `addDays`/`daysBetween` (`org-date`).
- **Waktu relatif**: hanya `<RelativeTime>` (`relativeAge` di `src/shared/lib/relative-age.ts`).
  Numerik di bawah 7 hari kalender di zona Organisasi; mulai 7 hari berupa tanggal (tahun hanya bila
  berbeda). Tidak pernah "kemarin dulu"/"lusa". Popover menampilkan `format.dateTime` lengkap.
- **Waktu audit**: menambahkan detik dan singkatan zona
  (`format.dateTime(ts, { seconds: true, zoneName: true })`) agar tidak ambigu.

`useOrgTimeZone()` mengembalikan `/me.tenant.timezone` (default `Asia/Jakarta`). Filter rentang
timestamp (`GET /audit`, `GET /me/time-entries`: `from` inklusif, `to` eksklusif) menyimpan hari
kalender di URL lalu mengonversinya: `from: dayStartInZone(search.from, tz)`,
`to: dayStartInZone(addDays(search.to, 1), tz)`.

## Slot fitur di shell dan detail Task

Kedua slot time-tracking disembunyikan selama `timeTrackingShown` di
`features/time-tracking/visibility.ts` bernilai `false` ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara)).

| Tempat | Komponen | Fitur |
|---|---|---|
| Bagian bawah panel ruang | `SidebarTimer` (lazy) dari `@/features/time-tracking/shell` | time-tracking |
| Bagian **Waktu** di kolom isi Detail task | `TaskTimerControl({task})` dari `@/features/time-tracking` | time-tracking |
| Bar atas Detail task (aksi utama) | `TaskReviewAction({task})` (kirim untuk review) dari `@/features/reviews` | reviews |
| Kolom utama Task / slot banner | `TaskReviewPanel({task})` (tersembunyi tanpa review), `TaskRevisionNotice({task})` dari `@/features/reviews` | reviews |
| Kolom isi Task paling atas, dan bar bawah di halaman penuh | `TaskDecisionSection` dan `TaskDecisionBar` di dalam `TaskDecisionProvider` (`features/reviews/components/task-decision.tsx`) | reviews |

## Route review, Knowledge, dan audit

| Route | Parameter dan perilaku |
|---|---|
| `/reviews` | `status`=pending\|decided, cursor, limit |
| `/reviews/$reviewId` | Mengalihkan (replace) ke `/tasks/$taskId` dengan `from` yang sama |
| `/knowledge` | q, kind, division_id, status=draft, cursor, limit |
| `/knowledge/$id` | Dokumen dan editor; layout `_editor` layar penuh, tanpa AppShell |
| `/admin/audit` | entity_type, entity_id, actor_id, from, to sebagai "YYYY-MM-DD", cursor, limit |
