import { Plural, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
} from "lucide-react";
import { Suspense, useRef, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { Division } from "@/api/generated/model/division";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useRestoreDivision } from "@/features/org/use-restore-division";
import { EmptyState } from "@/shared/async/empty-state";
import { CollapsibleFilters } from "@/shared/data-table/collapsible-filters";
import { DataTable } from "@/shared/data-table/data-table";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import type { DataTableColumn, ListQueryState } from "@/shared/data-table/types";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { StatusBadge } from "@/shared/display/status-badge";
import { SelectField } from "@/shared/forms/select-field";
import { useFormat } from "@/shared/lib/format";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const CreateDivisionDialog = lazyWithRetry(
  () => import("@/features/org/components/create-division-dialog"),
);
const ArchiveDivisionDialog = lazyWithRetry(
  () => import("@/features/org/components/archive-division-dialog"),
);

/** Names of the supervisors, or a muted "No supervisor" (never an empty cell). */
export function SupervisorNames({ people }: { people: readonly UserSummary[] }) {
  const { t } = useLingui();
  if (people.length === 0) return <span className="text-muted-foreground">{t`No supervisor`}</span>;
  return (
    <span className="line-clamp-2 [overflow-wrap:anywhere]">
      {people.map((p) => p.name).join(", ")}
    </span>
  );
}

/** Opens the division's first sibling page, Objectives (F-r4-020); Members and Teams are linked there. */
function DivisionLink({ division }: { division: Division }) {
  return (
    <Link
      to="/division"
      search={{ division: division.id }}
      className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline"
    >
      {division.name}
    </Link>
  );
}

/** Display only (fail closed): `Division.permissions`, as the rename dialog itself; the API decides. */
function canRename(division: Division) {
  return (
    division.permissions.can_edit === true && division.permissions.can_manage_supervisors === true
  );
}

/**
 * Row actions (UX §9.7, PLAN §4). Active division: a menu with "Rename division" (F-r4-039: opens
 * the rename dialog on the division's page) and "Archive division" (`can_archive`). Archived
 * division: a visible "Restore" (`can_archive`); every other flag is false while archived.
 * Display only; the API authorizes every call.
 */
function DivisionRowActions({
  division,
  onArchive,
  onRestore,
  restoring,
}: {
  division: Division;
  onArchive: (division: Division) => void;
  onRestore: (division: Division) => void;
  restoring: boolean;
}) {
  const { t } = useLingui();
  const name = division.name;
  const canArchive = division.permissions.can_archive === true;
  if (division.archived_at !== null) {
    if (!canArchive) return null;
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={t`Restore ${name}`}
        data-division-action={division.id}
        aria-disabled={restoring || undefined}
        className="pointer-coarse:h-11"
        onClick={() => {
          if (!restoring) onRestore(division);
        }}
      >
        {restoring ? (
          <Loader2Icon
            aria-hidden="true"
            data-icon="inline-start"
            className="animate-spin motion-reduce:animate-none"
          />
        ) : (
          <ArchiveRestoreIcon aria-hidden="true" data-icon="inline-start" />
        )}
        {t`Restore`}
      </Button>
    );
  }
  const rename = canRename(division);
  if (!rename && !canArchive) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t`Actions for ${name}`}
            data-division-action={division.id}
            className="pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {rename ? (
          <DropdownMenuItem
            render={<Link to="/division" search={{ division: division.id, rename: "division" }} />}
          >
            <PencilIcon aria-hidden="true" />
            {t`Rename division`}
          </DropdownMenuItem>
        ) : null}
        {canArchive ? (
          // Not destructive (W-31): archiving can be undone.
          <DropdownMenuItem onClick={() => onArchive(division)}>
            <ArchiveIcon aria-hidden="true" />
            {t`Archive division`}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Divisions list (cards below md, table from md) and its "Create division" dialog. */
/** "Create division" (`?new=division`): the page's primary action, in the PageHeader action slot. */
/** `secondary`: inside an empty state, while the header keeps the view's one primary (W-31). */
export function AddDivisionButton({ secondary = false }: { secondary?: boolean }) {
  const { t } = useLingui();
  const overlay = useOverlayParam("new");
  return (
    <Button
      type="button"
      variant={secondary ? "outline" : "default"}
      className="pointer-coarse:h-11"
      onClick={() => overlay.open("division")}
    >
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Create division`}
    </Button>
  );
}

type StatusFilter = "active" | "archived";

const isShown = (el: HTMLElement) => el.getClientRects().length > 0;

/** The visible row-action buttons of the list, in reading order (cards or table, not both). */
function visibleRowActions(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>("[data-division-action]")].filter(isShown);
}

/**
 * The id of the row next to `id` (the following one, else the preceding one): where focus goes
 * once `id` leaves the list (ARCH-3).
 */
function neighborOf(container: HTMLElement | null, id: string): string | null {
  if (!container) return null;
  const ids = visibleRowActions(container).map((el) => el.dataset.divisionAction ?? "");
  const i = ids.indexOf(id);
  if (i === -1) return null;
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

/**
 * After row `removedId` left the list (archived or restored), move focus to the neighbor row's
 * action, else the first division link, else the list. Waits (a few frames) for the row to go and
 * for an open dialog to finish closing; leaves focus alone when the row stays (e.g. an error).
 */
function focusAfterRemoval(
  container: HTMLElement | null,
  removedId: string,
  neighborId: string | null,
) {
  if (!container) return;
  let frames = 0;
  const step = () => {
    frames += 1;
    const removedShown = visibleRowActions(container).some(
      (el) => el.dataset.divisionAction === removedId,
    );
    const dialogOpen = document.querySelector('[data-slot="alert-dialog-content"]') !== null;
    if (removedShown || dialogOpen) {
      if (frames < 120) requestAnimationFrame(step);
      return;
    }
    // Focus is still somewhere useful (the user moved on, e.g. to the toast): keep it.
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const next = neighborId
      ? visibleRowActions(container).find((el) => el.dataset.divisionAction === neighborId)
      : undefined;
    const link = [...container.querySelectorAll<HTMLElement>("a[href]")].find(isShown);
    (next ?? link ?? container).focus();
  };
  requestAnimationFrame(step);
}

/**
 * Divisions list (cards below md, table from md): search, the "Active / Archived" filter
 * (`?archived=true`, sent as GET /divisions `archived=true`), row actions, and the "Create
 * division" and "Archive division" dialogs.
 */
export function DivisionsSection({
  query,
  q,
  archived,
  canManage,
}: {
  query: ListQueryState<Division>;
  /** Current `?q=` (division name search). */
  q: string | undefined;
  /** Current `?archived=true`: the list shows archived divisions. */
  archived: boolean;
  canManage: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const list = useListSearch();
  const overlay = useOverlayParam("new");
  const open = overlay.value === "division";
  const mounted = useMountAfterFirstOpen(open);
  const addButton = canManage ? <AddDivisionButton secondary /> : null;
  // Focus target once a row leaves the list (ARCH-3).
  const listRef = useRef<HTMLDivElement>(null);

  // "Archive division" confirmation: not URL-driven (ConfirmDialog, UX §6.4); `seq` remounts it
  // per opening so it starts from the row's version.
  const [archiveTarget, setArchiveTarget] = useState<{
    division: Division;
    seq: number;
    neighborId: string | null;
  } | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const onArchive = (division: Division) => {
    const neighborId = neighborOf(listRef.current, division.id);
    setArchiveTarget((prev) => ({ division, seq: (prev?.seq ?? 0) + 1, neighborId }));
    setArchiveOpen(true);
  };

  // "Restore": one request per row at a time (the button shows it is running).
  const restore = useRestoreDivision();
  const [restoringIds, setRestoringIds] = useState<ReadonlySet<string>>(() => new Set());
  const onRestore = (division: Division) => {
    if (restoringIds.has(division.id)) return;
    const neighborId = neighborOf(listRef.current, division.id);
    setRestoringIds((prev) => new Set(prev).add(division.id));
    void restore(division)
      // Also after "already active": the row leaves either way (focusAfterRemoval waits for it).
      .then(() => focusAfterRemoval(listRef.current, division.id, neighborId))
      .finally(() =>
        setRestoringIds((prev) => {
          const next = new Set(prev);
          next.delete(division.id);
          return next;
        }),
      );
  };

  const actions = (d: Division) => (
    <DivisionRowActions
      division={d}
      onArchive={onArchive}
      onRestore={onRestore}
      restoring={restoringIds.has(d.id)}
    />
  );

  const status: StatusFilter = archived ? "archived" : "active";
  const archivedDate = (d: Division) =>
    d.archived_at === null ? null : format.timestampDate(d.archived_at);

  const columns: DataTableColumn<Division>[] = [
    {
      id: "name",
      header: t`Name`,
      rowHeader: true,
      // Bound the name column so a long name wraps instead of pushing the other columns away.
      cell: (d) => (
        <div className="max-w-96 min-w-40">
          <DivisionLink division={d} />
        </div>
      ),
    },
    {
      id: "supervisors",
      header: t`Supervisors`,
      cell: (d) => <SupervisorNames people={d.supervisors} />,
      skeletonWidth: "50%",
    },
    {
      id: "team_count",
      header: t`Teams`,
      align: "end",
      skeletonWidth: "2rem",
      cell: (d) => d.team_count,
    },
    ...(archived
      ? [
          {
            id: "archived_at",
            header: t`Archived`,
            skeletonWidth: "6rem",
            className: "whitespace-nowrap",
            cell: (d: Division) => (
              <span className="font-numeric tabular-nums">{archivedDate(d)}</span>
            ),
          } satisfies DataTableColumn<Division>,
        ]
      : []),
    {
      id: "actions",
      header: t`Actions`,
      headerHidden: true,
      align: "end",
      // Archived rows carry a labelled "Restore" button; active rows a menu icon.
      className: archived ? "w-32" : "w-14",
      cell: actions,
    },
  ];

  return (
    // The page h1 ("Organization") and the active section link already name this list: no
    // second visible heading; the table caption stays for screen readers (W-4).
    <div ref={listRef} tabIndex={-1} className="grid gap-4 outline-none">
      <CollapsibleFilters
        label={t`Filter divisions`}
        search={<ListSearchBox q={q} placeholder={t`Division name`} />}
        activeCount={archived ? 1 : 0}
        className="md:grid-cols-[minmax(0,24rem)_minmax(0,12rem)]"
      >
        <SelectField
          label={t`Status`}
          value={status}
          options={[
            { value: "active", label: t`Active` },
            { value: "archived", label: t`Archived` },
          ]}
          onChange={(value) =>
            list.setFilters({ archived: value === "archived" ? true : undefined })
          }
        />
      </CollapsibleFilters>
      <DataTable
        caption={archived ? t`Archived divisions` : t`Divisions`}
        errorTitle={t`Divisions couldn’t be loaded`}
        query={query}
        getRowKey={(d) => d.id}
        paginationLabel={t`Divisions pages`}
        columns={columns}
        renderCard={(d) => {
          const date = archivedDate(d);
          return (
            <div className="flex items-start justify-between gap-3 rounded-xl border bg-card p-4">
              <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1">
                <DivisionLink division={d} />
                <p className="text-sm">
                  <SupervisorNames people={d.supervisors} />
                </p>
                <p className="font-numeric text-sm text-muted-foreground tabular-nums">
                  <Plural value={d.team_count} one="# team" other="# teams" />
                </p>
                {date !== null ? (
                  <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <StatusBadge tone="neutral" icon={ArchiveIcon}>
                      {t`Archived`}
                    </StatusBadge>
                    <span className="font-numeric tabular-nums">{date}</span>
                  </p>
                ) : null}
              </div>
              {actions(d)}
            </div>
          );
        }}
        cardSkeletonClassName={archived ? "h-34" : "h-26"}
        // Appearance follows this list: reserve a typical tenant's few divisions, not a full page.
        skeletonRows={3}
        empty={
          q ? (
            <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(["q"])} />
          ) : archived ? (
            <EmptyState
              kind="no-data"
              icon={<ArchiveIcon aria-hidden="true" className="size-5" />}
              title={t`No archived divisions`}
            />
          ) : (
            <EmptyState kind="no-data" title={t`No divisions yet`} action={addButton} />
          )
        }
      />
      {mounted ? (
        <Suspense fallback={null}>
          <CreateDivisionDialog open={open} onClose={overlay.close} />
        </Suspense>
      ) : null}
      {archiveTarget ? (
        <Suspense fallback={null}>
          <ArchiveDivisionDialog
            key={archiveTarget.seq}
            division={archiveTarget.division}
            open={archiveOpen}
            onOpenChange={setArchiveOpen}
            onRemoved={() =>
              focusAfterRemoval(
                listRef.current,
                archiveTarget.division.id,
                archiveTarget.neighborId,
              )
            }
          />
        </Suspense>
      ) : null}
    </div>
  );
}
