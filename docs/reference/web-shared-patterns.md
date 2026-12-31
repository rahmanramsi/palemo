# Pola bersama web

Referensi ini memuat pola `src/shared` di `web` untuk layar daftar, form, overlay, dan state
async. Katalog ekspor, picker, input, dan tampilan nilai ada di
[Komponen bersama web](web-shared-components.md). Bingkai halaman detail ada di
[Halaman detail web](web-detail-pages.md).

Setiap file di `src/shared` bertipe, kurang dari 300 baris, dan tanpa logika bisnis. Semua teks
melewati Lingui. Kode problem hanya diterjemahkan di `src/api/problem-messages.ts`.

## Layar daftar

Pedoman: [Tabel data](../design/data-tables.md#tabel-data).

Route dibuat tipis. `validateSearch` berjalan di chunk utama, jadi route hanya memakai `zod/mini`:

```tsx
const searchSchema = listSearchSchema({
  q: searchQuery,
  role: optionalEnum(["admin", "manager", "supervisor", "staff"]),
  sort: optionalEnum(["name", "created_at"]),
  dir: optionalEnum(["asc", "desc"]),
  new: optionalEnum(["user"]), // overlay param, see Overlay
});
export const Route = createFileRoute("/_app/admin/users")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<z.infer<typeof searchSchema>>() },
  component: UsersPage,
});
```

Komponen fitur:

```tsx
const search = Route.useSearch();
const list = useListSearch(); // cursor, limit, goToCursor, setLimit, setFilters, clearFilters
const query = useListUsers(
  { cursor: search.cursor, limit: search.limit, q: search.q, role: search.role },
  { query: { placeholderData: keepPreviousData } },
);
const hasFilters = Boolean(search.q || search.role);

<DataTable
  caption={t`Users`}
  errorTitle={t`Users couldn’t be loaded`}   // whole string, never built from the caption (UX "String utuh dengan placeholder dan plural ICU")
  query={query}
  getRowKey={(u) => u.id}
  columns={[
    { id: "name", header: t`Name`, rowHeader: true, sortable: true, cell: (u) => <Link …>{u.name}</Link> },
    { id: "role", header: t`Role`, cell: (u) => roleLabel(u.role) },
    { id: "actions", header: t`Actions`, headerHidden: true, cell: (u) => <RowMenu user={u} /> },
  ]}
  sort={{ by: search.sort, dir: search.dir ?? "asc", onChange: (sort, dir) => list.setFilters({ sort, dir }) }}
  renderCard={(u) => <UserCard user={u} />}
  empty={
    hasFilters
      ? <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(["q", "role"])} />
      : <EmptyState kind="no-data" title={t`No users yet`} action={<Button …>{t`Add user`}</Button>} />
  }
/>
```

`DataTable` sudah menangani hal berikut:

- Baris skeleton sebanyak `min(limit, 10)` dengan header asli.
- Peredupan, `aria-busy`, dan pager nonaktif selama `isPlaceholderData`.
- State error dengan retry dan ID request.
- `invalid_cursor` kembali ke halaman pertama.
- Pagination disembunyikan bila kedua cursor bernilai null.
- Kartu di bawah `md` (hanya CSS).

Aturan lain untuk layar daftar:

- **Kotak pencarian**: debounce 300 ms, lalu panggil `list.setFilters({ q }, { replace: true })`.
- **Ukuran halaman**: UI menawarkan 10/25/50. `limit` di URL menerima bilangan bulat 1..100
  (rentang kontrak). Nilai 30 yang diketik tangan dipertahankan dan tampil sebagai opsi tambahan.
  Nilai lain kembali ke 25.
- **Tempat filter**: `FilterBar` untuk beberapa filter yang tampil langsung mulai 1024 px, `FilterButton` untuk
  popover di semua lebar. Pedoman: [State tabel di URL](../design/data-tables.md#state-tabel-di-url).
- **Filter divisi**: `division_id: uuid` di skema route, opsi dari `useDivisionLookup()`. Jangan
  satu request per baris; nama di baris diambil dengan `divisionNames(lookup, ids)`.
- **Angka**: `align: "end"` (rata kanan, angka tabular). Tabel perbandingan tanpa kartu memakai
  `stickyFirstColumn`.
- **Lebar kolom**: set `width` pada kolom untuk layout tetap, agar tidak ada CLS saat baris tiba.
  Tabel di dalam kolom memakai `cardsBelow="container"`.
- **Load more di ponsel**: `useInfiniteQuery` + `nextCursorParam` + `flattenPages` +
  `LoadMoreButton`. Pedoman: [Pagination cursor](../design/data-tables.md#pagination-cursor).

## Daftar dan bidang baca

Pedoman: [Daftar dan bidang baca](../design/navigation.md#daftar-dan-bidang-baca).

`ListReader` (`shared/list-reader`) menampilkan daftar di kiri dan record terpilih di kanan. Notifikasi
memakainya; halaman lain membuka record di [panel samping](../design/navigation.md#daftar-dan-bidang-baca). Halamannya memakai
`PageFrame body="fill"`, dan pilihan ada di URL:

```tsx
<PageFrame title={t`Notifications`} body="fill">
  <ListReader
    name="notifications"                  // remembers scroll and collapsed groups
    scrollKey={filterKey}               // a new key starts at the top
    listLabel={t`Notifications`}
    readerLabel={t`Notification`}
    groups={[{ id: "all", items, paging }]}
    getKey={(item) => item.id}
    linkTo={(item) => ({ to: "/notifications", search: { item: item.id } })}
    renderRow={(item) => <ListRow title={item.title} … />}
    selectedKey={search.item ?? null}
    closeTo={{ to: "/notifications", search: {} }}
    query={query}
    empty={<EmptyState … />}
  >
    <ReaderHeader>{actions}</ReaderHeader>
    <ReaderBody>…</ReaderBody>
  </ListReader>
</PageFrame>
```

- **Lebar**: dua kolom bila wadahnya minimal 44rem. Di bawahnya daftar atau bidang baca tampil sendiri, dan
  menutup bidang baca kembali ke baris asalnya.
- **Keyboard**: `J`/`K` dan panah berpindah baris, Enter masuk ke bidang baca, Esc kembali.
- **Prop opsional**: `listWidth` (`narrow`, `medium`, `wide`), `listTop`, `listFooter`, `autoSelectFirst`,
  `onPrefetch` (dibatasi 12 per 10 detik), dan `readerEmpty`.
- **State**: `ReaderPending` selama memuat dan `ReaderError` untuk gagal atau tidak tersedia; daftar tetap
  bisa dipakai.
- **Baris**: `ListRow` (judul, waktu, cuplikan, tanda), atau isi sendiri dengan `ListRowLink`.

## Form

Pedoman: [Form dan field](../design/forms.md#form-dan-field).

Beri nama field form persis seperti body request (snake_case) agar `errors[].field` dari `422`
terpetakan 1:1.

```tsx
const errors = useApiFormErrors();
const createUser = useCreateUser();
const submit = useIdempotentAction((data: UserCreate, key) =>
  createUser.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
);
const form = useForm({
  ...apiFormOptions, // clears a field's server error when the user edits it
  defaultValues: { name: "", email: "", role: "staff" } as UserCreate,
  validators: { onChange: createUserBody }, // Orval Zod schema (full zod; feature chunk only)
  onSubmitInvalid: errors.focusFirstInvalid,
  onSubmit: async ({ value }) => {
    errors.clear();
    try {
      await submit(value);
      form.reset();
      overlay.close({ force: true });
    } catch (e) {
      errors.handleError(form, e);
    }
  },
});

<ApiForm form={form} formRef={errors.formRef} className="contents">
  <OverlayBody>
    <RequiredNote />
    <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
    <form.Field name="name">
      {(field) => (
        <FormField field={field} label={t`Name`} required description={t`Up to 200 characters.`}>
          {(control) => (
            <Input {...control} autoComplete="name" maxLength={200} value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)} onBlur={field.handleBlur} />
          )}
        </FormField>
      )}
    </form.Field>
  </OverlayBody>
  <OverlayFooter>
    <Button type="button" variant="outline" onClick={() => overlay.close()}>{t`Cancel`}</Button>
    <SubmitButton form={form} pendingLabel={t`Saving…`}>{t`Add user`}</SubmitButton>
  </OverlayFooter>
</ApiForm>
```

- **Waktu tampil error**: aturan tampil `FormField` menampilkan error setelah percobaan submit,
  setelah field diubah lalu ditinggalkan, atau dari server. Error dihitung ulang saat nilai berubah,
  jadi hilang begitu nilai benar. Pakai `validators.onChange` dengan skema, bukan
  `onBlur`/`onDynamic`.
- **Issue Zod**: dipetakan ke kode field API (`required`, `too_long`, `invalid_format`, …) dan
  ditampilkan lewat `fieldErrorMessage`. Refinement kustom:
  `.refine(fn, { params: { message: msg\`…\` } })`.
- **Edit**: kirim `If-Match: ifMatch(entity.version)`. Pada `412`, `FormErrorAlert` menawarkan
  "Load latest version" (`onLoadLatest`): refetch entity, pertahankan input user di form, dan pakai
  versi baru untuk simpan berikutnya. `428` ditampilkan sebagai bug klien dan dilaporkan.
- **Retry**: setelah gagal, retry memakai ulang Idempotency-Key selama payload tidak berubah. Payload
  yang berubah atau sukses mendapat key baru. `409 idempotency_in_progress` diulang oleh
  `QueryClient`.
- **Wajib**: `required` pada `FormField` memasang tanda wajib dan atribut HTML `required` pada
  kontrol (form memakai `noValidate`). Pedoman:
  [Satu konvensi wajib dan opsional](../design/fields-and-pickers.md#satu-konvensi-wajib-dan-opsional).
- **Satu slot error**: `FieldErrorMessage` adalah satu-satunya slot error, setelah hint. Pakai juga
  di field satu kali. `namedFieldErrorText` menulis error field server yang menyebut nama field-nya,
  untuk kontrol satu kali. `FormErrorAlert` memakainya untuk `422` yang tidak terpetakan, dengan
  label dari `api-field-labels.ts`.
- **Catatan wajib**: `RequiredNote` sekali per form yang punya field wajib. Jangan pernah
  "(optional)".
- **Deskripsi**: `FormField` menaruh `description` di bawah kontrol, untuk semua jenis field.
  Pedoman: [Isi form](../design/forms.md#isi-form).
- **Baris aksi**: `FormActions` untuk form halaman dan editor bagian inline: Cancel lebih dulu,
  aksi utama terakhir. `CancelLink` adalah tautan Cancel outline ke route induk, tanpa
  `aria-current`.
- **Error kontrol**: `useReportControlError` meneruskan error milik kontrol ke slot error
  `FormField`.

### Form edit

- Form edit Objective, pernyataan (visi dan misi), dan KPI hanya mengirim field yang berbeda dari
  nilai saat form dibuka. Setelah `412` dan **Load latest version**, field basi yang tidak disentuh
  tidak pernah menimpa perubahan orang lain. Record yang dimuat ulang hanya memberi versi baru untuk
  `If-Match`.
- Syarat lintas field (mis. `requireDivision` di `taskCreateFormSchema`) ditulis di skema tingkat
  form, bukan di validator field. TanStack Form berhenti di validator field yang tidak valid sebelum
  menjalankan skema form, sehingga error field lain tidak muncul pada submit pertama.
- Error `422` berbasis indeks dipetakan kembali menurut urutan pengiriman. Di `people-sheet`,
  `people[i].user_id` berurutan anggota lalu reviewer. Di `weight-editor`, `weights[i].weight` adalah
  baris ke-`i` dalam urutan KPI.

### Error field berindeks

`useApiFormErrors().handleError` memetakan path `errors[].field` seperti `shares[2].id` atau
`items.0.weight` ke field form yang tepat. Bila tidak ada, error jatuh ke leluhur terdekat
(`shares[2]`, lalu `shares`), sehingga error pada satu share tampil di picker shares. Path yang tidak
cocok tetap masuk ke `FormErrorAlert`.

### Kode problem

Setelah `bun run api:generate`, jalankan `bun run api:check-codes`. Perintah itu gagal bila kode yang
didokumentasikan di `apps/api/openapi.yaml` (setelah status seperti "409 `x`" atau setelah "code")
tidak punya pesan di `src/api/problem-messages.ts`.

## Overlay

Pedoman: [Penempatan form](../design/forms.md#penempatan-form).

State terbuka disimpan di URL, sehingga tombol Back Android menutup overlay. Bilah samping, **Cari**, dan lonceng
tidak punya alamat; di ponsel ketiganya memakai `useBackCloses` (`src/app/shell/back-layers.ts`) agar Back
menutupnya lebih dulu. Skema route wajib
menerima param itu (`new: optionalEnum(["user"])`, `edit: uuid`).

```tsx
// Page (eager):
const CreateUserDialog = lazyWithRetry(() => import("@/features/users/components/create-user-dialog"));
const overlay = useOverlayParam("new");
const open = overlay.value === "user";
const mounted = useMountAfterFirstOpen(open);
<Button onClick={() => overlay.open("user")}>{t`Add user`}</Button>
{mounted ? (
  <Suspense fallback={null}>
    <CreateUserDialog open={open} onClose={overlay.close} />
  </Suspense>
) : null}

// create-user-dialog.tsx (lazy chunk; default export):
<ResponsiveDialog open={open} onClose={onClose} title={t`Add user`} dirty={form.state.isDirty}>
  <ApiForm …>…</ApiForm>
</ResponsiveDialog>
```

Baca `isDirty` dengan `useStore(form.store, (s) => s.isDirty)`. Menutup saat ada perubahan (X, Esc,
overlay, swipe, Back, tautan, reload) menanyakan "Discard changes?". `overlay.close({ force: true })`
setelah simpan sukses melewati pertanyaan itu. `DiscardChangesGuard` juga bisa menjaga form route
secara mandiri.

- `ResponsiveDialog`: Dialog mulai `md`, Drawer bawah di bawahnya (90dvh, scroll di dalam, footer
  sticky dengan safe area, tombol X, VirtualKeyboardProvider). Komponen ini memakai `matchMedia`
  dengan nilai awal sinkron, karena Dialog dan Drawer tidak bisa sama-sama memegang form.
- `SideSheet`: sheet kanan untuk desktop, mis. picker anggota dan reviewer, atau edit record di
  samping daftar.
- `ConfirmDialog`: konfirmasi destruktif atau perubahan Role. Fokus dimulai di Cancel, dan label
  menyebut hasilnya. Tidak dikendalikan URL. Tampilkan error aksi sebagai children
  (`<FormErrorAlert />`).
- Jangan impor ketiga komponen itu (atau `@/components/ui/{dialog,alert-dialog,drawer,sheet}`)
  secara statis dari shell atau kode eager route. Selalu lewat `lazyWithRetry`.
- Hook ringan yang boleh dipakai kode eager: `useOverlayParam`, `useMountAfterFirstOpen`,
  `useOpening`, `useMediaQuery`/`MD_QUERY`, dan `useIsMobile` (di bawah `md`: Drawer, bukan
  Popover atau Dialog).

### Komponen lazy dengan `lazyWithRetry`

Setiap pemecahan di tingkat komponen (dialog, sheet, menu, bagian) memakai
`lazyWithRetry(() => import("…"), key?)` dari `lib/lazy.ts` di tingkat atas modul. ESLint melarang
`React.lazy` di luar `lib/lazy.ts`. Chunk route milik TanStack dan tetap seperti adanya.

Perilaku saat chunk hilang, misalnya karena deploy mengganti file ber-hash di bawah tab yang terbuka:

- Bila browser online, merender komponen me-reload halaman sekali per chunk dan versi aplikasi.
  Penandanya di `sessionStorage` `lazy_retry_reload:<entry chunk file>:<key or factory source>` dan
  dihapus setelah impor sukses.
- Saat offline atau setelah reload itu, error sampai ke UI error route. **Try again** memanggil
  `resetFailedLazyImports()` dan mengimpor ulang.
- Sampai saat itu komponen yang ditolak tetap ditolak. Membuat ulang komponen di setiap penolakan
  membuat React mengimpor ulang dalam loop ketat.
- Bila `sessionStorage` tidak tersedia, komponen tidak pernah me-reload halaman, karena tanpa
  penanda reload bisa berulang terus.

Panaskan chunk dengan `Component.preload()` (hover, fokus, idle). Pemanggilan ini tidak pernah
me-reload dan menghasilkan modul, atau `undefined` bila gagal.

## State async

- `ErrorState error onRetry`: pesan terjemahan, ID request yang bisa disalin, dan "Try again".
- `EmptyState kind="no-data" | "no-results"`: tidak pernah tampil saat memuat.
- Skeleton menyediakan ukuran akhir. Beri `SkeletonBlock`/`SkeletonCards` tinggi yang sama dengan
  konten. Pasangkan skeleton `aria-hidden` dengan `<LoadingStatus />`.
- `RequestIdCopy requestId` untuk setiap error yang menampilkan ID request.
