# src/shared

`src/shared` berisi pola UI yang dipakai semua fitur web. Setiap file bertipe, kurang dari 300
baris, dan tanpa logika bisnis. Semua teks melewati Lingui; kode problem hanya diterjemahkan di
`src/api/problem-messages.ts`.

## Indeks per kebutuhan

Kolom terakhir menautkan ke bagian dokumen pola yang menjelaskan cara memakainya.

| Kebutuhan | Komponen | File | Pola |
|---|---|---|---|
| Daftar dengan filter dan pagination | `DataTable`, `ListSearchBox`, `CursorPagination`, `useListSearch`, `listSearchSchema` | `data-table/`, `lib/search.ts` | [Layar daftar](../../../../docs/reference/web-shared-patterns.md#layar-daftar) |
| Load more di ponsel | `LoadMoreButton`, `nextCursorParam`, `flattenPages` | `data-table/` | [Layar daftar](../../../../docs/reference/web-shared-patterns.md#layar-daftar) |
| Form dengan error API | `ApiForm`, `FormField`, `FormErrorAlert`, `useApiFormErrors`, `useIdempotentAction` | `forms/` | [Form](../../../../docs/reference/web-shared-patterns.md#form) |
| Form edit dengan `If-Match` | `FormErrorAlert` (`onLoadLatest`), `useApiFormErrors` | `forms/` | [Form edit](../../../../docs/reference/web-shared-patterns.md#form-edit) |
| Dialog, sheet, konfirmasi | `ResponsiveDialog`, `SideSheet`, `ConfirmDialog`, `useOverlayParam` | `overlays/` | [Overlay](../../../../docs/reference/web-shared-patterns.md#overlay) |
| Komponen lazy | `lazyWithRetry` | `lib/lazy.ts` | [Komponen lazy](../../../../docs/reference/web-shared-patterns.md#komponen-lazy-dengan-lazywithretry) |
| Memuat, kosong, error | `ErrorState`, `EmptyState`, `SkeletonBlock`, `LoadingStatus`, `RequestIdCopy` | `async/` | [State async](../../../../docs/reference/web-shared-patterns.md#state-async) |
| Memilih orang | `PeoplePicker`, `LazyPeoplePicker` | `pickers/` | [PeoplePicker](../../../../docs/reference/web-shared-components.md#peoplepicker) |
| Memilih banyak opsi (chip) | `OptionMultiPicker` | `pickers/` | [OptionMultiPicker](../../../../docs/reference/web-shared-components.md#optionmultipicker) |
| Label divisi dan tim | `useDivisionLookup`, `useTeamLookup` | `lookups/` | [Lookup](../../../../docs/reference/web-shared-components.md#lookup) |
| Memilih dari daftar server | `DivisionSelectField`, `RemoteSelectControl`, `useRemoteSearch` | `pickers/` | [Picker server](../../../../docs/reference/web-shared-components.md#picker-yang-mencari-di-server) |
| Pilihan tetap | `SelectField`, `SelectControl`, `SearchableSelectControl` | `forms/` | [Pilihan](../../../../docs/reference/web-shared-components.md#pilihan) |
| Angka desimal | `NumberInput`, `parseDecimal`, `decimalToText` | `forms/` | [Angka desimal](../../../../docs/reference/web-shared-components.md#angka-desimal) |
| Tanggal | `DateField` | `pickers/date-field.tsx` | [Tanggal](../../../../docs/reference/web-shared-components.md#tanggal-dengan-datefield) |
| Format angka, tanggal, persen | `useFormat` | `lib/format.ts` | [Tampilan nilai](../../../../docs/reference/web-shared-components.md#tampilan-nilai) |
| Badge dan progres | `StatusBadge`, `RiskBadge`, `ProgressBar` | `display/` | [Tampilan nilai](../../../../docs/reference/web-shared-components.md#tampilan-nilai) |
| Markdown dari user | `LazySafeMarkdown`, `preloadSafeMarkdown` | `lib/lazy-safe-markdown.tsx` | [Markdown aman](../../../../docs/reference/web-shared-components.md#markdown-aman) |
| Menampilkan aksi sesuai izin | `usePermissions`, `canEdit` | `lib/permissions.ts` | [Izin tampilan](../../../../docs/reference/web-shared-components.md#izin-tampilan) |
| Tanggal di zona Organisasi | `useOrgTimeZone`, `todayInZone`, `dayStartInZone`, `addDays` | `lib/org-date.ts` | [Zona waktu Organisasi](../../../../docs/reference/web-shared-components.md#zona-waktu-organisasi) |
| Membuat Task | `create-task-dialog`, `useCreateTask`, `TaskParent` | `tasks/` | [Katalog per folder](../../../../docs/reference/web-shared-components.md#katalog-per-folder) |
| Halaman detail record | `DetailPage`, `DetailFallback`, `DetailSection`, `DetailUnavailable` | `detail/` | [Halaman detail web](../../../../docs/reference/web-detail-pages.md) |
| Ringkasan record di sheet | `DetailSummary` | `detail/` | [State dan sheet](../../../../docs/reference/web-detail-pages.md#state-dan-sheet) |
| Error aksi satu klik | `useActionErrorToast` | `async/action-error-toast` | [Edit dan error aksi](../../../../docs/reference/web-detail-pages.md#edit-dan-error-aksi) |

## Aturan yang dijaga lint

- Tidak ada `<select>` asli, `<datalist>`, atau `type=date/time/month/week/color` di luar
  `src/components/ui`. Lihat [Komponen field dan picker](../../../../docs/design/fields-and-pickers.md#komponen-field-dan-picker).
- Tidak ada `rounded-*` pada kontrol field. Lihat
  [Satu skala radius dari tema](../../../../docs/design/fields-and-pickers.md#satu-skala-radius-dari-tema).
- `React.lazy` hanya di `lib/lazy.ts`; komponen lain memakai `lazyWithRetry`.
- Tidak ada `dangerouslySetInnerHTML`.

Pedoman tampilan dan interaksi ada di [Pedoman UI/UX](../../../../docs/design/README.md).
