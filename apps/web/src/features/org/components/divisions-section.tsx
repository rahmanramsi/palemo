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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { divisionRowActions, opensDivisionRecord } from "@/features/org/division-row-actions";
import type { DivisionListPlace } from "@/features/org/components/org-page";
import { useRestoreDivision } from "@/features/org/use-restore-division";
import { EmptyState } from "@/shared/async/empty-state";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { PageFrame } from "@/shared/components/page-frame";
import { DataTable } from "@/shared/data-table/data-table";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import type { DataTableColumn, ListQueryState } from "@/shared/data-table/types";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useFormat } from "@/shared/lib/format";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const CreateDivisionDialog = lazyWithRetry(
  () => import("@/features/org/components/create-division-dialog"),
);
const DivisionNameDialog = lazyWithRetry(
  () => import("@/features/org/components/division-name-dialog"),
);
const ArchiveDivisionDialog = lazyWithRetry(
  () => import("@/features/org/components/archive-division-dialog"),
);

export function SupervisorNames({ people }: { people: readonly UserSummary[] }) {
  const { t } = useLingui();
  if (people.length === 0) return <span className="text-muted-foreground">{t`No supervisor`}</span>;
  return (
    <span className="line-clamp-2 [overflow-wrap:anywhere]">
      {people.map((p) => p.name).join(", ")}
    </span>
  );
}

const divisionLinkClass =
  "font-medium outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring";

function ArchivedDate({ division }: { division: Division }) {
  const { t } = useLingui();
  const format = useFormat();
  if (division.archived_at === null) return null;
  const date = format.timestampDate(division.archived_at);
  return (
    <span className="text-[0.8125rem] font-normal text-muted-foreground">
      {t`Archived ${date}`}
    </span>
  );
}

function DivisionLink({ division, place }: { division: Division; place: DivisionListPlace }) {
  if (place === "console" || opensDivisionRecord(division)) {
    return (
      <Link
        to={place === "console" ? "/admin/divisions/$divisionId" : "/divisions/$divisionId"}
        params={{ divisionId: division.id }}
        className={divisionLinkClass}
      >
        {division.name}
      </Link>
    );
  }
  return (
    <Link to="/division" search={{ division: division.id }} className={divisionLinkClass}>
      {division.name}
    </Link>
  );
}

function DivisionRowActions({
  division,
  onRename,
  onArchive,
  onRestore,
  restoring,
}: {
  division: Division;
  onRename: (division: Division) => void;
  onArchive: (division: Division) => void;
  onRestore: (division: Division) => void;
  restoring: boolean;
}) {
  const { t } = useLingui();
  const name = division.name;
  const allowed = divisionRowActions(division);
  if (division.archived_at !== null) {
    if (!allowed.restore) return null;
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={t`Restore ${name}`}
        data-division-action={division.id}
        aria-disabled={restoring || undefined}
        className="relative z-10 pointer-coarse:h-11"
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
  const rename = allowed.rename;
  const canArchive = allowed.archive;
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
            className="relative z-10 pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {rename ? (
          <DropdownMenuItem onClick={() => onRename(division)}>
            <PencilIcon aria-hidden="true" />
            {t`Rename division`}
          </DropdownMenuItem>
        ) : null}
        {canArchive ? (
          <DropdownMenuItem onClick={() => onArchive(division)}>
            <ArchiveIcon aria-hidden="true" />
            {t`Archive division`}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AddDivisionButton({ inBar = false }: { inBar?: boolean }) {
  const { t } = useLingui();
  const overlay = useOverlayParam("new");
  return (
    <Button
      type="button"
      variant={inBar ? "default" : "outline"}
      className={inBar ? barActionSizeClass : "pointer-coarse:h-11"}
      onClick={() => overlay.open("division")}
    >
      {inBar ? (
        <BarActionLabel icon={PlusIcon} label={t`Create division`} />
      ) : (
        <>
          <PlusIcon aria-hidden="true" data-icon="inline-start" />
          {t`Create division`}
        </>
      )}
    </Button>
  );
}

type StatusFilter = "active" | "archived";

const isShown = (el: HTMLElement) => el.getClientRects().length > 0;

function visibleRowActions(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>("[data-division-action]")].filter(isShown);
}

function neighborOf(container: HTMLElement | null, id: string): string | null {
  if (!container) return null;
  const ids = visibleRowActions(container).map((el) => el.dataset.divisionAction ?? "");
  const i = ids.indexOf(id);
  if (i === -1) return null;
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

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

export function DivisionsSection({
  query,
  q,
  archived,
  seesArchived,
  canManage,
  place,
}: {
  query: ListQueryState<Division>;
  q: string | undefined;
  archived: boolean;
  seesArchived: boolean;
  canManage: boolean;
  place: DivisionListPlace;
}) {
  const { t } = useLingui();
  const list = useListSearch();
  const overlay = useOverlayParam("new");
  const open = overlay.value === "division";
  const mounted = useMountAfterFirstOpen(open);
  const addButton = canManage ? <AddDivisionButton /> : null;
  const listRef = useRef<HTMLDivElement>(null);

  const [renameTarget, setRenameTarget] = useState<Division | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const onRename = (division: Division) => {
    setRenameTarget(division);
    setRenameOpen(true);
  };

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

  const restore = useRestoreDivision();
  const [restoringIds, setRestoringIds] = useState<ReadonlySet<string>>(() => new Set());
  const onRestore = (division: Division) => {
    if (restoringIds.has(division.id)) return;
    const neighborId = neighborOf(listRef.current, division.id);
    setRestoringIds((prev) => new Set(prev).add(division.id));
    void restore(division)
      .then(() => focusAfterRemoval(listRef.current, division.id, neighborId))
      .finally(() =>
        setRestoringIds((prev) => {
          const next = new Set(prev);
          next.delete(division.id);
          return next;
        }),
      );
  };

  const actions = (d: Division) =>
    canManage ? (
      <DivisionRowActions
        division={d}
        onRename={onRename}
        onArchive={onArchive}
        onRestore={onRestore}
        restoring={restoringIds.has(d.id)}
      />
    ) : null;

  const status: StatusFilter = archived ? "archived" : "active";

  const columns: DataTableColumn<Division>[] = [
    {
      id: "name",
      header: t`Name`,
      rowHeader: true,
      minWidth: "12rem",
      cell: (d) => (
        <span className="grid min-w-0">
          <DivisionLink division={d} place={place} />
          <ArchivedDate division={d} />
        </span>
      ),
    },
    {
      id: "supervisors",
      header: t`Supervisors`,
      width: "13rem",
      grow: 36,
      cell: (d) => <SupervisorNames people={d.supervisors} />,
      skeletonWidth: "16rem",
    },
    {
      id: "team_count",
      header: t`Teams`,
      width: "5rem",
      grow: 8,
      align: "end",
      skeletonWidth: "2rem",
      cell: (d) => d.team_count,
    },
    {
      id: "actions",
      header: t`Actions`,
      headerHidden: true,
      align: "end",
      width: "9rem",
      skeletonWidth: "2rem",
      cell: actions,
    },
  ];

  return (
    <PageFrame title={t`Divisions`} actions={canManage ? <AddDivisionButton inBar /> : null}>
      <div
        role="search"
        aria-label={t`Filter divisions`}
        className="flex flex-wrap items-center gap-2"
      >
        <ListSearchBox
          q={q}
          placeholder={t`Division name`}
          className="min-w-0 flex-1 basis-48 sm:max-w-64"
        />
        {seesArchived ? (
          <Tabs
            value={status}
            onValueChange={(value) =>
              list.setFilters({ archived: value === "archived" ? true : undefined })
            }
            className="max-sm:w-full"
          >
            <TabsList aria-label={t`Status`} className="max-sm:w-full">
              <TabsTrigger value="active" className="px-3">
                {t`Active`}
              </TabsTrigger>
              <TabsTrigger value="archived" className="px-3">
                {t`Archived`}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        ) : null}
      </div>
      <div ref={listRef} tabIndex={-1} className="outline-none">
        <DataTable
          cardsBelow="container"
          narrow="rows"
          rowClassName="relative h-12 has-aria-expanded:bg-muted/50"
          caption={archived ? t`Archived divisions` : t`Divisions`}
          errorTitle={t`Divisions couldn’t be loaded`}
          query={query}
          getRowKey={(d) => d.id}
          paginationLabel={t`Divisions pages`}
          columns={columns}
          renderCard={(d) => (
            <div className="relative flex items-start justify-between gap-2 py-2 ps-4 pe-2">
              <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5 py-1">
                <DivisionLink division={d} place={place} />
                <p className="text-[0.8125rem] text-muted-foreground">
                  <SupervisorNames people={d.supervisors} />
                </p>
                {d.team_count > 0 ? (
                  <p className="font-numeric text-[0.8125rem] text-muted-foreground tabular-nums">
                    <Plural value={d.team_count} one="# team" other="# teams" />
                  </p>
                ) : null}
                <ArchivedDate division={d} />
              </div>
              {actions(d)}
            </div>
          )}
          cardSkeletonClassName={archived ? "h-32" : "h-24"}
          skeletonRows={3}
          empty={
            q ? (
              <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(["q"])} />
            ) : archived ? (
              <EmptyState kind="no-data" title={t`No archived divisions`} />
            ) : (
              <EmptyState kind="no-data" title={t`No divisions yet`} action={addButton} />
            )
          }
        />
      </div>
      {mounted && canManage ? (
        <Suspense fallback={null}>
          <CreateDivisionDialog open={open} onClose={overlay.close} />
        </Suspense>
      ) : null}
      {renameTarget ? (
        <Suspense fallback={null}>
          <DivisionNameDialog
            open={renameOpen}
            onClose={() => setRenameOpen(false)}
            division={renameTarget}
          />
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
    </PageFrame>
  );
}
