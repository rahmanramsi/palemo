# src/shared — patterns for waves 3–5

Shared UI patterns built in W2. Every file is typed, < 300 lines, and has no business logic.
All text goes through Lingui; problem codes are translated only in `src/api/problem-messages.ts`.

| Folder | What |
|---|---|
| `lib/search.ts` | Zod-mini search schemas: `listSearchSchema`, `listSearchMiddlewares`, `cursorPagination`, `optionalEnum`, `optionalText`, `searchQuery`, `isoDate`, `uuid`, `isPageSize` |
| `lib/safe-markdown.tsx` | `SafeMarkdown` (react-markdown + GFM, no raw HTML, URL allowlist) — import only via `lib/lazy-safe-markdown.tsx` (`LazySafeMarkdown`, `preloadSafeMarkdown`) |
| `lib/lazy.ts` | `lazyWithRetry` (the only component-level lazy loader, §3.1) with `.preload()` |
| `lib/permissions.ts` | Display-only: `usePermissions`, `canEdit(resource)` (no role helpers: use contract flags) |
| `lib/org-date.ts` | Org calendar: `useOrgTimeZone` (`/me.tenant.timezone`), `todayInZone`, `daysBetween`, `dayStartInZone`, `addDays` |
| `lib/format.ts` | `useFormat()` → `number`, `percent` (API 0..100), `date` (`YYYY-MM-DD`, no TZ shift), timestamps in the org zone: `dateTime` (`{ seconds, zoneName }`), `time`, `timestampDate`, `timestampDay`, `weekday`, `dayLabel`; `relative`; Intl cached per locale + zone ([UX: Bahasa, tanggal, dan angka](../../UX-GUIDELINES.md#bahasa-tanggal-dan-angka), W6) |
| `data-table/` | `DataTable` (set `width` on columns for a fixed layout: no CLS when rows arrive; `cardsBelow="container"` for tables inside a column), `ListSearchBox` (`hint` for query syntax), `CursorPagination`, `SortableHeader`, `useListSearch`, `useInvalidCursorReset`, `LoadMoreButton` + `nextCursorParam`/`flattenPages` |
| `forms/` | `FormField`, `FieldErrorMessage` (the one error slot, after the hint; use it in one-off fields too, [UX: Satu konvensi wajib dan opsional](../../UX-GUIDELINES.md#satu-konvensi-wajib-dan-opsional)), `namedFieldErrorText` (a server field error that names its field, for one-off controls; `FormErrorAlert` uses it for unmapped 422s, labels from `api-field-labels.ts`, F-r7-003), `Textarea size="sm"|"md"` (the two textarea heights, F-r7-063), `RequiredMark`, `RequiredNote` (once per form with a required field; never “(optional)”, [UX: Satu konvensi wajib dan opsional](../../UX-GUIDELINES.md#satu-konvensi-wajib-dan-opsional)), `ApiForm`, `SubmitButton`, `FormActions` (the action row of page forms and inline section editors: Cancel first, primary last, F-r8-025) + `CancelLink` (outline Cancel link to the parent route, no `aria-current`, F-r8-020), `FormErrorAlert`, `useApiFormErrors`, `apiFormOptions`, `useIdempotentAction`, `useIdempotencyKey`, `useReportControlError` (a control's own error → the FormField error slot), `NumberInput` + `parseDecimal`/`decimalToText`, `SelectField` (labelled select for URL list filters; `searchable` = client-filtered Combobox for short preloaded lists; `numeric` for years), `FormField` puts `description` under the control (every field type, [UX: Isi form](../../UX-GUIDELINES.md#isi-form)), `SelectControl` / `SearchableSelectControl` (the bare controls for `FormField` and custom wiring; `loading` shows "…" for a value not yet in `options`, otherwise "Unknown"). No native `<select>`, `<datalist>` or `type=date/time/month/week/color` (ESLint `fieldGuard`, [UX: Komponen field dan picker](../../UX-GUIDELINES.md#komponen-field-dan-picker)) |
| `pickers/` | `DateField` (the one date field: typed date + lazy Calendar, see §6), `PeoplePicker` (GET /people, single/multi; options show the person's divisions), `LazyPeoplePicker`, `DivisionSelectControl`/`DivisionSelectField` (server search, optional `permission` flag), `RemoteSelectControl` + `useRemoteSearch` (any server-searched single choice: teams, templates; the chosen label comes from the cached lookup or one GET by id, never a preload), `ComboboxDrawer` (phone Drawer of every long single combobox, [UX: Popover di desktop, drawer di ponsel](../../UX-GUIDELINES.md#popover-di-desktop-drawer-di-ponsel): server search, or `clientFilter` + `limit` for preloaded lists; `clearText` omitted = required), `OptionLabel` (the one option layout: label never truncated, muted secondary on its own line, max two lines), `ChipsDrawer` (phone Drawer of a multi-select chip combobox, used by PeoplePicker `multiple` and OptionMultiPicker), `OptionMultiPicker` (chips; client-filtered or `search` = server), `sameIds` |
| `lookups/` | `useDivisionLookup` (+ `divisionNames`, `divisionsWhere`), `DivisionLookupError` (inline error + retry when the lookup fails), `useTeamLookup`: one cached request each for LABELS; `useDivisionSearch`/`useTeamSearch`: picker searches (`q` + `limit`) |
| `display/` | `StatusBadge` (tone + icon + text), `RiskBadge`/`riskLabels`, `ProgressBar` (bar + visible %) |
| `overlays/` | `useOverlayParam`, `useMountAfterFirstOpen`, `useOpening`, `useMediaQuery`/`MD_QUERY`, `useIsMobile` (below `md`: Drawer instead of Popover/Dialog) (light); `ResponsiveDialog`, `SideSheet`, `ConfirmDialog`, `DiscardChangesGuard`, `OverlayBody`/`OverlayFooter` (lazy-load these) |
| `tasks/` | The one "New task" dialog (`create-task-dialog`, lazy-load it) for standalone, project and KPI parents (`TaskParent` type is light), its schema and `useCreateTask` |
| `async/` | `EmptyState`, `ErrorState`, `RequestIdCopy`, `SkeletonText`/`SkeletonBlock`/`SkeletonCards`, `LoadingStatus` |
| `detail/` | The one detail frame (§8): `DetailPage` (+ `DetailBody`; slots `childList`, `main`, `asideTop`, `aside`), `DetailSection`, `DetailFacts`, `DetailBanner`, `DetailRecordId` (+ `shortRecordId`: the UUID's random tail "…6f5d1c2a", also for audit IDs), `DetailOwner` ("Created by" pair from `created_by_user`, left out when null), `DetailFallback`/`DetailSkeleton`/`DetailHeaderSkeleton` (`actions` reserves the header actions from a /me hint, `metaLinesOnPhone`)/`DetailUnavailable`, `DetailSummary` (sheets), `DetailOverflowMenu`, `isRecordId`, `isUnavailableError` |

## 1. List screen ([UX: Tabel data](../../UX-GUIDELINES.md#tabel-data))

Route (thin; `validateSearch` runs in the main chunk, so only `zod/mini` here):

```tsx
const searchSchema = listSearchSchema({
  q: searchQuery,
  role: optionalEnum(["admin", "manager", "supervisor", "staff"]),
  sort: optionalEnum(["name", "created_at"]),
  dir: optionalEnum(["asc", "desc"]),
  new: optionalEnum(["user"]), // overlay param, see §3
});
export const Route = createFileRoute("/_app/users")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<z.infer<typeof searchSchema>>() },
  component: UsersPage,
});
```

Feature component:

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

DataTable already handles: skeleton rows (`min(limit, 10)`, real header), dimming + `aria-busy` +
disabled pager while `isPlaceholderData`, error state with retry and request ID, `invalid_cursor`
→ first page, pagination hidden when both cursors are null, cards below `md` (CSS only).
Search box: debounce 300 ms and call `list.setFilters({ q }, { replace: true })`.
Page size: the UI offers 10/25/50; `limit` in the URL accepts any integer 1..100 (the contract
range; a hand-edited 30 is kept and shown as an extra option), anything else falls back to 25.
Division filter: `division_id: uuid` in the route schema, options from `useDivisionLookup()`
(never one request per row; resolve row names with `divisionNames(lookup, ids)`).
Numbers: `align: "end"` (right-aligned, Manrope tabular). Comparison tables without cards:
`stickyFirstColumn`.

Phone "Load more" ([UX: Pagination cursor](../../UX-GUIDELINES.md#pagination-cursor)): `useInfiniteQuery` + `nextCursorParam` + `flattenPages` + `LoadMoreButton`.

## 2. Form ([UX: Form dan field](../../UX-GUIDELINES.md#form-dan-field))

Name form fields exactly like the request body (snake_case) so 422 `errors[].field` maps 1:1.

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

- Error timing (§8.3) is handled by `FormField` display rules: shown after a submit attempt, after
  the field was changed and left, or from the server; errors recompute on change so they clear as
  soon as the value is fixed. Use `validators.onChange` with the schema (not `onBlur`/`onDynamic`).
- Zod issues are mapped to the API field codes (`required`, `too_long`, `invalid_format`, …) and
  shown via `fieldErrorMessage`. Custom refinements: `.refine(fn, { params: { message: msg\`…\` } })`.
- Edits: send `If-Match: ifMatch(entity.version)`. On 412 `FormErrorAlert` offers
  "Load latest version" (`onLoadLatest`): refetch the entity, keep the user's input in the form, and
  use the new version for the next save. 428 is shown as a client bug and reported.
- Retry after a failure reuses the Idempotency-Key while the payload is unchanged; a changed
  payload or a success gets a new key. 409 `idempotency_in_progress` is retried by the QueryClient.
- `required` on `FormField` = [UX: Satu konvensi wajib dan opsional](../../UX-GUIDELINES.md#satu-konvensi-wajib-dan-opsional) mark + HTML `required` on the control (the form is `noValidate`).

## 3. Overlays ([UX: Penempatan form](../../UX-GUIDELINES.md#penempatan-form))

The open state lives in the URL, so Android Back closes the overlay. The route schema must accept
the param (`new: optionalEnum(["user"])`, `edit: uuid`).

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

Read `isDirty` with `useStore(form.store, (s) => s.isDirty)`. Closing while dirty (X, Esc,
overlay, swipe, Back, links, reload) asks "Discard changes?"; `overlay.close({ force: true })` after
a successful save skips it. `DiscardChangesGuard` can also guard route forms on its own.

- `ResponsiveDialog`: Dialog from `md`, bottom Drawer below (90dvh, inner scroll, sticky footer
  with safe area, X button, VirtualKeyboardProvider). Uses `matchMedia` with a synchronous initial
  value because Dialog and Drawer cannot both hold the form.
- `SideSheet`: right sheet for desktop (members/reviewers pickers, record edits next to the list).
- `ConfirmDialog`: destructive/role-change confirmation; focus starts on Cancel; labels name the
  outcome. Not URL-driven. Show action errors as children (`<FormErrorAlert />`).
- Never import these three (or `@/components/ui/{dialog,alert-dialog,drawer,sheet}`) statically
  from the shell or a route's eager code: always behind `lazyWithRetry` (§3.1).

### 3.1 Lazy components: `lazyWithRetry` (`lib/lazy.ts`)

Every component-level split (dialogs, sheets, menus, sections) uses
`lazyWithRetry(() => import("…"), key?)` at module top level; `React.lazy` is banned by ESLint
outside `lib/lazy.ts` (route chunks are TanStack's and stay as they are). When the chunk is missing
(a deploy replaced the hashed files under an open tab) and the browser is online, rendering the
component reloads the page once per chunk and app version (sessionStorage
`lazy_retry_reload:<entry chunk file>:<key or factory source>`, cleared after a successful import).
Offline or after that reload, the error reaches the route error UI, whose "Try again" calls
`resetFailedLazyImports()` and imports again. Until then the rejected component stays rejected:
re-creating it on every rejection made React re-import in a tight loop. When `sessionStorage` is
unavailable, the component never reloads the page, because without the mark the reload could loop. Warm a chunk with `Component.preload()` (hover, focus, idle):
it never reloads and resolves to the module, or `undefined` on failure.

## 4. Async states

- `ErrorState error onRetry`: translated message + copyable request ID + "Try again".
- `EmptyState kind="no-data" | "no-results"`: never while loading.
- Skeletons reserve the final size: give `SkeletonBlock`/`SkeletonCards` the same height as the
  content; pair `aria-hidden` skeletons with `<LoadingStatus />`.
- `RequestIdCopy requestId` for any error that shows a request ID.

## 5. Pickers and lookups

### PeoplePicker (KPI PIC, project people, task assignee, team members, supervisors)

`GET /people` (active users of the caller's tenant that the caller may read). Server search:
300 ms debounce, request only while open, superseded requests aborted (React Query signal),
20 suggestions (refine by typing). The value is `UserSummary` objects so chips keep names.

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

- `filters`: `role`, `division_id` (the `/people` query params). There is no `status` param:
  `/people` only returns active users.
- Dirty check for multi pickers: `sameIds(draft, saved)`.
- 422 errors on `user_ids[3]`-style fields are not mapped to the picker; they appear in
  `FormErrorAlert`'s unmapped list.

### OptionMultiPicker (chips)

Chips combobox (`value`/`onValueChange` are id arrays, the request shape). Divisions and teams:
pass `search` (input/open state) and run `useDivisionSearch`/`useTeamSearch` with its debounced
text while open (server search, [UX: Combobox mencari di server](../../UX-GUIDELINES.md#combobox-mencari-di-server)); `labels` names preselected ids. Small fixed lists may pass
all `options` without `search` (client filter). Pass `isLoading`/`error` from the query; use
inside `FormField` with `control`.

### Lookups

`useDivisionLookup()` / `useTeamLookup({ divisionId })` read ONE page of 100 (contract max) with a
5 min `staleTime` and the same key everywhere, so all screens share one request for row and chip
LABELS. Org mutations invalidate `getListDivisionsQueryKey()`/`getListTeamsQueryKey()`, which also
refreshes the lookups.

Pickers never list that page ([UX: Combobox mencari di server](../../UX-GUIDELINES.md#combobox-mencari-di-server), [UX: Komponen field dan picker](../../UX-GUIDELINES.md#komponen-field-dan-picker)): division, team and template pickers search the server
like `PeoplePicker` (`filter={null}`, `q` debounced 300 ms + `limit` 20, query enabled only while
open, React Query aborts the superseded request, the chosen item stays in `items` and keeps its
label). Phones open them in a Drawer titled with the field label ([UX: Popover di desktop, drawer di ponsel](../../UX-GUIDELINES.md#popover-di-desktop-drawer-di-ponsel)).

```tsx
<DivisionSelectField label={t`Division`} value={divisionId} allLabel={t`All divisions`}
  permission="can_view_dashboard" onValueChange={(division_id) => list.setFilters({ division_id })} />
<FormField choice field={field} label={t`Division`} required>
  {(control) => <DivisionSelectControl {...control} permission="can_create_task" value={v}
    onValueChange={(id) => field.handleChange(id ?? "")} onBlur={field.handleBlur} />}
</FormField>
// Any other server list: own the query, pass its result.
const search = useRemoteSearch(value, knownLabel);
const result = useTemplateSearch(search.q, search.open, REMOTE_LIMIT);
<RemoteSelectControl search={search} value={value} options={…} isFetching={result.isFetching}
  error={result.error} noneText={t`No templates yet.`} triggerLabel={t`Show templates`}
  fallbackTitle={t`Template`} onValueChange={…} />
```

## 6. Inputs and display (W3 screens)

```tsx
// Date (API `format: date`): value "YYYY-MM-DD" or "" (same contract as the old DateInput).
<DateField {...control} value={field.state.value} onValueChange={field.handleChange}
  onBlur={field.handleBlur} min={startDate || undefined} />

// Few fixed choices: Select. Short preloaded lists: `searchable`. Server lists: §5 pickers.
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

The suffix is `aria-hidden`: put the unit in the label too (e.g. "Weight (%)").
Zod for text-number fields: validate with `.refine(t => parseDecimal(locale, t) !== null, …)`.

DateField (`pickers/date-field.tsx`, [UX: Komponen field dan picker](../../UX-GUIDELINES.md#komponen-field-dan-picker) [UX: Tanggal bisa diketik](../../UX-GUIDELINES.md#tanggal-bisa-diketik)..[UX: JavaScript awal tidak bertambah](../../UX-GUIDELINES.md#javascript-awal-tidak-bertambah)):

- Typed text in the app-language order (`id` DD/MM/YYYY, `en` MM/DD/YYYY; the pattern is shown
  under the field and linked with `aria-describedby`), parsed on blur or Enter (`date-text.ts`, no
  date library). Enter commits, then submits the form as usual (after React renders the value).
- Text that is not a date, or is outside `min`/`max`, stays in the box with "Enter the date as …" /
  "Enter a date on or after …"; the value is not changed and the surrounding `<form>` cannot submit
  (a native submit guard runs before React's `onSubmit` and focuses the field). Inside `FormField`
  the error goes to the field's error slot through `useReportControlError` (`data-invalid` on the
  Field); outside, DateField shows it under itself.
- The calendar button (selected date in its `aria-label`) opens a Popover from `md`, a bottom Drawer
  below (`useIsMobile()`), titled with the field's visible label (without the required mark).
  Focus returns to the calendar button on close (`finalFocus`, also on the Drawer).
- Lazy: `date-field-popup.tsx` (Popover/Drawer) and `date-field-calendar.tsx` (react-day-picker,
  date-fns, `en-US` + `id` locales) are separate chunks, preloaded on input focus and button
  hover/focus; until the popup chunk arrives the button shows a spinner (same size) and a status
  for screen readers, then the calendar sits behind a skeleton of its exact size (fixed 6 weeks)
  and an error boundary.
- Time zone: the calendar runs in `useOrgTimeZone()` (today = the org's today); values are
  converted to TZDate only inside the calendar chunk and read back as `YYYY-MM-DD` in that zone.
  Never `toISOString()` a date-only value.
- Width: `w-full sm:w-48` by default; `className` sets the wrapper width.

Fields ([UX: Komponen field dan picker](../../UX-GUIDELINES.md#komponen-field-dan-picker), [UX: Komponen field dan picker](../../UX-GUIDELINES.md#komponen-field-dan-picker) [UX: Semua field tampil seragam](../../UX-GUIDELINES.md#semua-field-tampil-seragam)/[UX: Satu skala radius dari tema](../../UX-GUIDELINES.md#satu-skala-radius-dari-tema)): the look (radius `rounded-lg`, `h-9`/`pointer-coarse:h-11`,
border, focus ring, invalid, disabled) comes only from `src/components/ui`. Never pass `rounded-*`
(or height/border overrides) to `Input`, `Textarea`, `SelectTrigger`, `ComboboxInput`,
`ComboboxChips`, `InputGroup`, `DateField` or `SelectField`; ESLint rejects `rounded`/`rounded-*` there.
Cards, panels, dialogs and sheets use `rounded-xl`; small controls `rounded-lg`; pills `rounded-full`.

```tsx
const format = useFormat();
format.percent(project.progress);      // "87.5%" / "87,5%" — the ONE percent format (W6)
format.date(task.due_date);            // "Dec 11, 2026" — deadlines are always absolute
<RiskBadge risk={project.risk} />      // ✓ On track / ! At risk / ⏱ Late (status tokens)
<StatusBadge tone="info" icon={…}>{i18n._(taskStatusLabels[s])}</StatusBadge>
<ProgressBar value={project.progress} label={t`Progress`} />   // role=progressbar + visible %
```

Numbers in tables: column `align: "end"` (Manrope tabular). Elsewhere add
`font-numeric tabular-nums` to changing/aligned numbers ([UX: Font dan angka](../../UX-GUIDELINES.md#font-dan-angka)).

## 7. Wave 4 additions (reviews, timer, knowledge, audit)

### Markdown (W9): `LazySafeMarkdown`

```tsx
import { LazySafeMarkdown, preloadSafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
<LazySafeMarkdown fallbackLines={8}>{article.body_markdown}</LazySafeMarkdown>
// Editor preview tab: onPointerEnter/onFocus={preloadSafeMarkdown}
```

- Raw HTML in the Markdown is dropped (`skipHtml`), never rendered; no `dangerouslySetInnerHTML`
  anywhere (the ESLint ban has no exception any more).
- URLs: `http`, `https`, `mailto` and relative only; `javascript:`, `data:`, `vbscript:` … become
  plain text. External links open in a new tab with `rel="noopener noreferrer nofollow ugc"`.
- Images load only from same-origin paths (CSP `img-src 'self'`), lazily, `referrerPolicy
  no-referrer`; other image URLs become a link "Image: alt", so viewing never calls a third party.
- Headings shift one level (`#` → `<h2>`, under the page `<h1>`; `headingOffset` to change).
  Tables and code blocks scroll horizontally in focusable regions. GFM: tables, task lists,
  strikethrough, autolinks, footnotes.
- Never import `@/shared/lib/safe-markdown` statically (react-markdown is ~40 kB gzip).

### Permissions (display only)

```tsx
const canAudit = usePermissions()?.view_audit === true; // /me.permissions flag, no role names
{canEdit(article) ? <Link to="/knowledge/$id/edit" …>{t`Edit`}</Link> : null}
```

False while `/me` is unknown. Screens still render 403 (`isForbiddenError` → `<Forbidden embedded />`)
and 404 (`isNotFoundError` → "not found", also for other-tenant ids).

### Organization time zone

**Rule: every date and time in the UI uses the organization time zone, never the browser's.**

- Timestamps (RFC 3339 `*_at`): only through `useFormat()` (`dateTime`, `time`, `timestampDate`,
  `timestampDay` for grouping keys, `weekday`, `dayLabel` for "today/yesterday"). The hook reads
  `useOrgTimeZone()`; non-component code calls the plain `formatDateTime(locale, ts, timeZone)` etc.
  with an explicit zone (`currentOrgTimeZone()`). Never `toLocale*String`, `new Intl.DateTimeFormat`,
  `getHours/getDate/getDay` or `ts.slice(0, 10)` on a timestamp.
- Calendar dates (`YYYY-MM-DD`, `format: date`): `format.date()` (formatted in UTC: no zone).
  "Today" = `todayInZone()`; day arithmetic = `addDays`/`daysBetween` (org-date).
- Relative times: only `<RelativeTime>` (`relativeAge` in `src/shared/lib/relative-age.ts`): numeric
  below 7 calendar days in the organization zone, a date from 7 days (year only when it differs),
  never "kemarin dulu"/"lusa"; the popover shows the full `format.dateTime`. Audit times add seconds + zone abbreviation
  (`format.dateTime(ts, { seconds: true, zoneName: true })`) because they must be unambiguous.

`useOrgTimeZone()` returns `/me.tenant.timezone` (default `Asia/Jakarta`). Timestamp range filters
(`GET /audit`, `GET /me/time-entries`: `from` inclusive, `to` exclusive) keep calendar days in the
URL and convert: `from: dayStartInZone(search.from, tz)`, `to: dayStartInZone(addDays(search.to, 1), tz)`.

### Indexed field errors

`useApiFormErrors().handleError` maps `errors[].field` paths like `shares[2].id` or `items.0.weight`
to the exact form field, else its nearest ancestor (`shares[2]`, then `shares`), so an error on one
share lands on the shares picker. Unmatched paths still go to `FormErrorAlert`.

### Problem codes

After `bun run api:generate`, run `bun run api:check-codes`: it fails when a code documented in
`v2/api/openapi.yaml` (after a status like "409 `x`" or after "code") has no message in
`src/api/problem-messages.ts`.

### Feature slots (W4 foundation)

| Where | Component | Owner |
|---|---|---|
| Top bar (md+), `data-slot="timer"`, fixed `w-44` | `ShellTimer` (lazy) from `@/features/time-tracking/shell` | time-tracking |
| Phone strip above bottom nav, `shell-timer-bar` utility (`pointer-events-none`; content sets `pointer-events-auto`) | `TimerBar` (lazy) from `@/features/time-tracking/shell` | time-tracking |
| Task detail aside | `TaskTimerControl({task})` from `@/features/time-tracking` | time-tracking |
| Task detail header (primary action) | `TaskReviewAction({task})` (submit for review) from `@/features/reviews` | reviews |
| Task main column / banner slot | `TaskReviewPanel({task})` (hidden without reviews), `TaskRevisionNotice({task})` from `@/features/reviews` | reviews |

The shell imports `@/features/time-tracking/shell`, never the feature's `index.ts`: Rolldown hoists
every module reachable from an entry-imported barrel into the initial bundle.

Routes: `/reviews` (`status`=pending|decided, cursor, limit), `/reviews/$reviewId` (page, not an
overlay: linkable, Back keeps the queue filters), `/knowledge` (q, kind, division_id, status=draft,
cursor, limit), `/knowledge/new` (template; creates a draft and replaces itself with the editor),
`/knowledge/$id`, `/knowledge/$id/edit` (full-screen `_editor` layout, no AppShell), `/audit` (entity_type,
entity_id, actor_id, from, to as "YYYY-MM-DD", cursor, limit).

## 8. Detail pages ([UX: Halaman detail](../../UX-GUIDELINES.md#halaman-detail), [UX: Satu header detail](../../UX-GUIDELINES.md#satu-header-detail)…[UX: Semua detail memakai `DetailPage`](../../UX-GUIDELINES.md#semua-detail-memakai-detailpage))

Every detail route renders `DetailPage` (`detail/detail-page.tsx`); sheets use `DetailSummary`.
No feature builds its own detail header, grid, skeleton or not-found state.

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
  title={project.name}                  // <h1 id=PAGE_HEADING_ID>, last breadcrumb item
  module={t`Projects`}                  // document.title "<name> – Projects – Palemo" (UX "Judul dokumen")
  crumbs={[{ label: t`Projects`, link: { to: "/projects" } }]}   // hierarchy, not history (UX "Breadcrumb di desktop, tautan induk di ponsel")
  navArea="/projects"                   // only when no nav entry matches the URL (e.g. /tasks/…)
  status={<ProjectStatusBadge … />}
  meta={<DivisionName … />}             // division, "Created by <name>" label + value, no colon (DetailOwner) next to the status
  recordId={project.id}                 // "ID 01a26417 [copy]" at the end of the status line (UX "Satu header detail")
  primaryAction={canEdit ? <Button>{t`Edit`}</Button> : null}       // the ONE filled action
  overflowActions={[{ id: "delete", label: t`Delete project`, icon: Trash2Icon, destructive: true,
    disabledReason: hasTasks ? t`Only a project without tasks can be deleted.` : undefined,
    onSelect: () => confirm("delete") }]}                             // "More" menu (UX "Satu header detail")
  banner={cancelled ? <DetailBanner>{…who, when}</DetailBanner> : null}  // one banner (UX "Ditutup, diarsipkan, atau hanya lihat")
  facts={[{ label: t`Dates`, value: <DateRange … /> }, start ? {…} : null]}  // ≤ 5, <dl> (UX "Ringkasan fakta kunci"); null = empty, folded away
  sectionNav={<DivisionSectionNav … />} // sibling pages of one object (UX "Halaman saudara satu objek"), under the header;
                                        // every section nav is <SectionNav>/<SectionNavLink>
                                        // (shared/components/section-nav.tsx, includeSearch: false)
  childList={<ProjectTasksSection … />} // the main child list: first in the main column (UX "Urutan bagian menurut frekuensi")
  main={<><ProjectDescription … /><RecordActivitySlot type="project" id={id} /></>}
  asideTop={<TimeCard … />}             // optional quick panel: top of aside from lg; after main below lg (UX "Panel pendukung di bawah konten utama", F-r5-033)
  aside={<ProjectPeopleSection … />}    // lg: 2/3 + 1/3 (min 20rem); below lg after main (UX "Satu kolom, panel samping di bawah")
>
  {dialogs}                             // lazy overlays of the page
</DetailPage>
```

- **Breadcrumb / parent** ([UX: Breadcrumb di desktop, tautan induk di ponsel](../../UX-GUIDELINES.md#breadcrumb-di-desktop-tautan-induk-di-ponsel)): from `lg` a breadcrumb (`nav aria-label="Breadcrumb"`, current
  item `aria-current="page"`); below `lg` one "← <parent>" link (the last crumb). Never both.
- **Actions** ([UX: Satu header detail](../../UX-GUIDELINES.md#satu-header-detail), [UX: Aksi dari `permissions` di respons](../../UX-GUIDELINES.md#aksi-dari-permissions-di-respons)): show only what the response's `permissions` allow, whatever the entry
  route. An action the role never has is left out; one blocked by state is listed in "More" as
  disabled with `disabledReason` (shown under its label, readable on touch). Destructive actions
  open a `ConfirmDialog` with "<Verb> <object>" + "Cancel" ([UX: Konfirmasi destruktif menyebut aksi dan objek](../../UX-GUIDELINES.md#konfirmasi-destruktif-menyebut-aksi-dan-objek)).
- **Facts** ([UX: Ringkasan fakta kunci](../../UX-GUIDELINES.md#ringkasan-fakta-kunci)): `<dl>` strip under the header, ≤ 5 pairs in priority order; phones show the first
  3 and "Show more details". Don't repeat the header status there.
- **Phone primary action** ([UX: Aksi utama dalam jangkauan jempol](../../UX-GUIDELINES.md#aksi-utama-dalam-jangkauan-jempol)): `stickyPrimaryOnPhone` moves `primaryAction` into a full-width
  bar docked directly on the bottom nav (`bottom: var(--shell-bottom-h)`; no gap for content to show
  through, F-r5-035), with a spacer so it never covers the page end. `--shell-bottom-h` counts the
  phone timer strip only while a timer runs (`[data-timer-running]`, base.css), so every docked bar
  (this one, the review decision bar on phones, form footers) sits on the nav or on the timer.
  `useDetailBarHeight` keeps `--detail-bar-h` equal to the bar's measured height (it wraps to two
  rows with long labels); the spacer and `--sticky-footer-h` (scroll padding) use it (F-r3-030).
  Pass ONE button (secondary steps go to "More") so the bar stays one row at 360 px.
- **Review decisions** ([UX: Keputusan di bar bawah hanya di halaman review](../../UX-GUIDELINES.md#keputusan-di-bar-bawah-hanya-di-halaman-review)): `decisionBar` (review page only) is a sticky bar at the bottom on
  every width, one row at 360 px (full labels, icons left out below `sm`, buttons grow from their
  label; F-r4-018). Both bars are `p-2` below `sm`. No other detail has a bottom bar.
- **Bars never cover the focused field** ([UX: Aksi utama dalam jangkauan jempol](../../UX-GUIDELINES.md#aksi-utama-dalam-jangkauan-jempol)): both bars carry `data-detail-bar`; base.css adds
  their height to `scroll-padding-block-end` (`--sticky-footer-h`) and `useKeepFocusAboveBar`
  scrolls a focused/growing field (and the phone keyboard opening) to just above the bar.
- **Edit in place** ([UX: Model edit sesuai ukuran](../../UX-GUIDELINES.md#model-edit-sesuai-ukuran)): an edit mode keeps the section's shape: e.g. KPI weights are fields in
  each KPI row/card (`useWeightEditor` → `input(kpi)`), with total + Cancel / Save in a bar docked
  at the bottom (`data-sticky-footer` for scroll padding), never a separate editor that hides values.
- **One-click action errors** ([UX: Konflik versi selalu terlihat](../../UX-GUIDELINES.md#konflik-versi-selalu-terlihat), [UX: Kegagalan disebut spesifik, penyebab tidak dikarang](../../UX-GUIDELINES.md#kegagalan-disebut-spesifik-penyebab-tidak-dikarang)): `useActionErrorToast()` (`shared/async/action-error-toast`)
  → `(error, reload)`: a 412 gets "This changed since you opened it." + "Reload" (no blame, one
  sentence); other errors their problem message. Rapid clicks on one row are sent one after another
  with the newest known version (checklist ticks), so a user never conflicts with themselves.
- **Tab titles of record pages** ([UX: Judul dokumen](../../UX-GUIDELINES.md#judul-dokumen)): the detail frame sets "<name> – <module> – Palemo"; edit
  pages and other pages about one record call `useRecordPageDocumentTitle(name, t`Edit`, module)`
  → "<name> – Edit – Projects – Palemo" (division overview: "<division> – Overview – Palemo").
- **Child lists** ([UX: Isi utama dan panel metadata](../../UX-GUIDELINES.md#isi-utama-dan-panel-metadata), [UX: Urutan bagian menurut frekuensi](../../UX-GUIDELINES.md#urutan-bagian-menurut-frekuensi), [UX: Daftar anak dibatasi](../../UX-GUIDELINES.md#daftar-anak-dibatasi), [UX: Satu kolom, panel samping di bawah](../../UX-GUIDELINES.md#satu-kolom-panel-samping-di-bawah), F-r4-012): the KPI / task list goes in `childList`, first
  in the main column beside the aside, so the daily work starts right under the facts. Its
  `DataTable` sets `cardsBelow="container"`: cards while its own container is narrower than 48rem
  (the 2/3 column at 1280), the table when there is room; never a sideways scroll. Show 10 rows and "View all (n)" (project: `?tasks=all` opens search + pager in place;
  objective: `?kpis=all`, which also caps the "Tasks by KPI" panels). A table must fit its column at
  1280 px: give every column but the name a `width` (fixed layout), fold secondary values into
  the name cell's second line (KPI: direction · weight · PIC) and pair related values in one cell
  (KPI Target with "From <start>") instead of adding columns; the name gets `minWidth`.
- **Long text** ([UX: Satu kolom, panel samping di bawah](../../UX-GUIDELINES.md#satu-kolom-panel-samping-di-bawah)): names and free text in cells, facts and cards use `[overflow-wrap:anywhere]`
  or `truncate` + `title`; every flex/grid ancestor needs `min-w-0` and card grids a base
  `grid-cols-1` (= `minmax(0,1fr)`), or one long word widens the page.
- **Edits** ([UX: Model edit sesuai ukuran](../../UX-GUIDELINES.md#model-edit-sesuai-ukuran)): no form inside view mode. Record fields are edited in a `ResponsiveDialog` opened
  from "More" or a section's "Edit" (task: `?edit=details|planning`; division supervisors:
  `?supervisors=edit`); dialog footer order is Cancel, then the named Save.
- **Each fact once** ([UX: Ringkasan fakta kunci](../../UX-GUIDELINES.md#ringkasan-fakta-kunci), [UX: Pakai glosarium di semua tempat](../../UX-GUIDELINES.md#pakai-glosarium-di-semua-tempat)): a value appears in one place (header meta, facts or a section);
  the empty value word is "Not set" (`DueDate stacked` for facts: date line + context line, no "·").
- **Sections**: `DetailSection id title action card?` (h2 + action in the title row; `card` for aside
  panels). Save buttons never sit in the aside ([UX: Isi utama dan panel metadata](../../UX-GUIDELINES.md#isi-utama-dan-panel-metadata)): edit aside data in a `ResponsiveDialog`.
- **Activity** ([UX: Riwayat dan aktivitas dalam satu aliran](../../UX-GUIDELINES.md#riwayat-dan-aktivitas-dalam-satu-aliran), [UX: Bagian bawah dimuat saat terlihat](../../UX-GUIDELINES.md#bagian-bawah-dimuat-saat-terlihat)): only history the API has. Task/review: the review history. Project,
  objective and task: `RecordActivitySlot` (`features/audit/record-activity-slot.tsx`) shows the
  record's audit trail for callers with `view_audit` only (newest first, merged repeats, "Show older
  activity" cursor pages, chunk loaded when scrolled near, its own error + retry); everyone else
  and an empty trail → no section, not "No activity" (api-gaps F-r4-011).
- **Narrow table cells** (F-r4-009): a cell never spills into the next column. `ProgressBar
  stacked` (value above a full-width bar) for columns ≤ 7rem; inline bars shrink before the value.
  Number pairs ("3 of 8") stay on one line and their column is sized for the longest locale; date
  ranges wrap (balanced) instead. Lists side by side only when each table still fits (the
  division overview stacks its four lists, F-r4-010).
- **States**: `DetailSkeleton` has the same slots and sizes (crumb, title, status line, facts,
  main + aside); `DetailHeaderSkeleton crumb meta facts` is its header alone, for frames that render
  their body while the record loads (the division frame). `DetailUnavailable` is the one
  404/403/400/422/malformed-id page (no status code, request ID, red icon or breadcrumb, [UX: Tidak ditemukan dan tanpa akses tampil sama](../../UX-GUIDELINES.md#tidak-ditemukan-dan-tanpa-akses-tampil-sama)); its
  link goes to the given list only when the role has that list in its navigation, otherwise to the
  role's home (admins: Organization, F-r3-021). Unknown paths inside the app: `routes/_app/$.tsx`
  shows "Page not available" in the shell.
- **Sheets** ([UX: Satu header detail](../../UX-GUIDELINES.md#satu-header-detail)): `<DetailSummary status facts>{sections}</DetailSummary>` inside `SideSheet` /
  `ResponsiveDialog` (the overlay title names the record; no breadcrumb or second `<h1>`).
- **Nav highlight** ([UX: Sidebar dua level dan breadcrumb di level ketiga](../../UX-GUIDELINES.md#sidebar-dua-level-dan-breadcrumb-di-level-ketiga)): `navArea` marks the shell's link to that href as current while the
  detail is mounted (no entry-chunk code).

- **Object with sibling pages** ([UX: Halaman saudara satu objek](../../UX-GUIDELINES.md#halaman-saudara-satu-objek)): the division's Objectives (`/division`), Members
  (`/division/members`) and Teams (`/org/divisions/$id`) render `DivisionFrame`
  (`features/objectives/components/division-header.tsx`): `DetailPage` with crumb to the level above,
  facts, copyable ID, one primary action ("Edit vision and mission", or "Rename division" when that
  is the only one) and "More" for the other (`?about=edit`, `?rename=division`, both dialogs owned
  by the frame so saving stays on the page, F-r4-019); an unknown or forbidden `?division=` shows
  `DetailUnavailable` "Division not available" (F-r4-005), `sectionNav`, vision and mission (two lines from md,
  fixed height) above the page's own content. While the division loads it renders
  `DetailHeaderSkeleton` + the same body, so the list loads in parallel and nothing shifts.
- **App start** ([UX: Memuat tanpa layout shift](../../UX-GUIDELINES.md#memuat-tanpa-layout-shift)): `index.html` has a static shell skeleton (`#boot-shell`, styled in
  base.css, shown by `data-boot` from theme-init.js) visible while the JS and `GET /me` load.

Detail routes on the frame: `tasks/$taskId`, `projects/$projectId`, `objectives/$objectiveId`,
`knowledge/$id`, `reviews/$reviewId`, `org/divisions/$divisionId` and the other division sibling
pages; `DetailSummary`: audit event sheet and the division's team sheet (read-only view). A KPI has no detail route: it is a section of its objective (`/objectives/<id>#kpi-<kpi id>`,
edit route `objectives/$objectiveId/kpis/$kpiId/edit`). Users have no detail sheet (list + action
dialogs only).
