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

import { ActiveDivisionLink } from "@/app/active-division";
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
import { divisionRowActions, opensDivisionRecord } from "@/features/org/division-row-actions";
import { useRestoreDivision } from "@/features/org/use-restore-division";
import { EmptyState } from "@/shared/async/empty-state";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { PageFrame } from "@/shared/components/page-frame";
import { DataTable } from "@/shared/data-table/data-table";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { ListToolbar } from "@/shared/data-table/list-toolbar";
import type { DataTableColumn, ListQueryState } from "@/shared/data-table/types";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { StatusBadge } from "@/shared/display/status-badge";
import { SelectField } from "@/shared/forms/select-field";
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

const divisionLinkClass = "font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline";

function DivisionLink({ division }: { division: Division }) {
  if (opensDivisionRecord(division)) {
    return (
      <Link
        to="/org/divisions/$divisionId"
        params={{ divisionId: division.id }}
        className={divisionLinkClass}
      >
        {division.name}
      </Link>
    );
  }
  return (
    <ActiveDivisionLink
      divisionId={division.id}
      to="/division"
      search={{}}
      className={divisionLinkClass}
    >
      {division.name}
    </ActiveDivisionLink>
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
            className="pointer-coarse:size-11"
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
  canManage,
}: {
  query: ListQueryState<Division>;
  q: string | undefined;
  archived: boolean;
  canManage: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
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

  const actions = (d: Division) => (
    <DivisionRowActions
      division={d}
      onRename={onRename}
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
      minWidth: "12rem",
      cell: (d) => <DivisionLink division={d} />,
    },
    {
      id: "supervisors",
      header: t`Supervisors`,
      width: "13rem",
      grow: archived ? 28 : 36,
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
    ...(archived
      ? [
          {
            id: "archived_at",
            header: t`Archived`,
            width: "8rem",
            grow: 14,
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
      width: archived ? "8.5rem" : "4rem",
      skeletonWidth: "2rem",
      cell: actions,
    },
  ];

  return (
    <PageFrame title={t`Divisions`} actions={canManage ? <AddDivisionButton inBar /> : null}>
      <ListToolbar
        label={t`Filter divisions`}
        search={<ListSearchBox q={q} placeholder={t`Division name`} />}
        filter={{
          title: t`Filter divisions`,
          chips: archived ? [{ key: "archived", name: t`Status`, value: t`Archived` }] : [],
          fields: (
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
          ),
        }}
      />
      <div ref={listRef} tabIndex={-1} className="outline-none">
        <DataTable
          cardsBelow="container"
          caption={archived ? t`Archived divisions` : t`Divisions`}
          errorTitle={t`Divisions couldn’t be loaded`}
          query={query}
          getRowKey={(d) => d.id}
          paginationLabel={t`Divisions pages`}
          columns={columns}
          renderCard={(d) => {
            const date = archivedDate(d);
            return (
              <div className="flex items-start justify-between gap-3 rounded-xl border bg-card p-3">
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
          cardSkeletonClassName={archived ? "h-32" : "h-24"}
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
