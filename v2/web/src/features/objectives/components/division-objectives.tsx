import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangleIcon,
  ArchiveIcon,
  ChevronRightIcon,
  ClockIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  LockIcon,
  MoreHorizontalIcon,
  PlusIcon,
} from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import type { Mission } from "@/api/generated/model/mission";
import type { MissionSummaryItem } from "@/api/generated/model/missionSummaryItem";
import type { Objective } from "@/api/generated/model/objective";
import type { RiskStatus } from "@/api/generated/model/riskStatus";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useExportObjectivesFile } from "@/features/objective-import/export";
import { toast } from "@/components/ui/toast-manager";
import {
  Achievement,
  KpiCountNumber,
  ObjectiveCard,
  ObjectiveLink,
  ObjectiveRisk,
} from "@/features/objectives/components/objective-cells";
import { DivisionViewSwitch } from "@/features/objectives/components/division-view-switch";
import { ObjectiveRowActions } from "@/features/objectives/components/objective-row-actions";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { DivisionGoalMapEntry } from "@/features/objectives/goal-map/lazy";
import { useCollapsedMissionGroups } from "@/features/objectives/mission-groups";
import { isArchivedMission, missionLabel, useMissionSummary } from "@/features/objectives/missions";
import { useDeleteObjective } from "@/features/objectives/mutations";
import { useDivisionObjectivesByMission } from "@/features/objectives/queries";
import { currentYear, yearElapsedPercent, yearOptions } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { CollapsibleFilters } from "@/shared/data-table/collapsible-filters";
import { DataTable } from "@/shared/data-table/data-table";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import type { DataTableColumn, ListQueryState } from "@/shared/data-table/types";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { riskStatusLabels, StatusBadge } from "@/shared/display/status-badge";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { SelectField } from "@/shared/forms/select-field";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const ObjectiveDialog = lazyWithRetry(
  () => import("@/features/objectives/components/objective-dialog"),
);
const DeleteDialog = lazyWithRetry(() => import("@/features/objectives/components/delete-dialog"));

const routeApi = getRouteApi("/_app/division/");
const riskOptions = ["late", "at_risk", "on_track", "not_measured"] as const;
const mapHeightClass = "h-[min(72svh,44rem)] min-h-80";

type MissionGroup = {
  mission: Mission;
  summary: MissionSummaryItem | null;
  objectives: Objective[];
};

function buildGroups(
  summary: readonly MissionSummaryItem[],
  objectives: readonly Objective[],
  filters: { missionId: string | undefined; risk: boolean },
): MissionGroup[] {
  const byMission = new Map<string, Objective[]>();
  for (const o of objectives) {
    const list = byMission.get(o.mission.id);
    if (list) list.push(o);
    else byMission.set(o.mission.id, [o]);
  }
  const groups: MissionGroup[] = summary.map((item) => ({
    mission: item.mission,
    summary: item,
    objectives: byMission.get(item.mission.id) ?? [],
  }));
  const known = new Set(groups.map((g) => g.mission.id));
  for (const o of objectives) {
    if (known.has(o.mission.id)) continue;
    known.add(o.mission.id);
    groups.push({ mission: o.mission, summary: null, objectives: byMission.get(o.mission.id)! });
  }
  return groups.filter(
    (g) =>
      (!filters.missionId || g.mission.id === filters.missionId) &&
      (!filters.risk || g.objectives.length > 0),
  );
}

function staticQuery(rows: Objective[]): ListQueryState<Objective> {
  return {
    data: { items: rows, next_cursor: null, prev_cursor: null },
    error: null,
    isPending: false,
    isPlaceholderData: false,
    refetch: () => undefined,
  };
}

const pendingQuery: ListQueryState<Objective> = {
  data: undefined,
  error: null,
  isPending: true,
  isPlaceholderData: false,
  refetch: () => undefined,
};

export function DivisionObjectives({
  division,
  divisionId,
  year,
  canCreate,
  canManage,
  canEditMissions,
  permissionsPending = false,
}: {
  division: Division | undefined;
  divisionId: string;
  year: number;
  canCreate: boolean | undefined;
  canManage: boolean | undefined;
  canEditMissions: boolean;
  permissionsPending?: boolean;
}) {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const { i18n } = useLinguiRuntime();
  const list = useListSearch();
  const navigate = useNavigate({ from: "/division/" });
  const view = search.view === "map" ? "map" : "list";
  const onMap = view === "map";
  const objectivesQuery = useDivisionObjectivesByMission({
    divisionId,
    year,
    risk: onMap ? undefined : search.risk,
    missionId: onMap ? undefined : search.mission,
  });
  const summaryQuery = useMissionSummary(onMap ? undefined : divisionId, year);
  const groupFolds = useCollapsedMissionGroups(divisionId, year);
  const newOverlay = useOverlayParam("new");
  const editOverlay = useOverlayParam("edit");
  const aboutOverlay = useOverlayParam("about");
  const createOpen = newOverlay.value === "objective";
  const editId = editOverlay.value;
  const dialogOpen =
    (canCreate === true && createOpen) || (canManage === true && editId !== undefined);
  const dialogMounted = useMountAfterFirstOpen(dialogOpen);
  const [shownEditId, setShownEditId] = useState(editId);
  if (editId !== undefined && editId !== shownEditId) setShownEditId(editId);
  const [shownCreate, setShownCreate] = useState(createOpen);
  if (dialogOpen && createOpen !== shownCreate) setShownCreate(createOpen);
  const [createMissionId, setCreateMissionId] = useState<string | undefined>(undefined);
  const openCreate = (missionId?: string) => {
    setCreateMissionId(missionId);
    newOverlay.open("objective");
  };

  const del = useDeleteObjective();
  const [toDelete, setToDelete] = useState<{ objective: Objective; seq: number } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteMounted = useMountAfterFirstOpen(deleteOpen);

  const elapsed = yearElapsedPercent(year);
  const thisYear = currentYear();
  const deleteName = toDelete?.objective.name ?? "";
  const hasMissions = division ? division.missions.length > 0 : undefined;
  const actions = (o: Objective) =>
    canManage ? (
      <ObjectiveRowActions
        objective={o}
        onEdit={o.permissions?.can_edit === true ? (x) => editOverlay.open(x.id) : undefined}
        onDelete={
          o.permissions?.can_delete === true
            ? (x) => {
                setToDelete((prev) => ({ objective: x, seq: (prev?.seq ?? 0) + 1 }));
                setDeleteOpen(true);
              }
            : undefined
        }
      />
    ) : null;

  let primary: ReactNode = null;
  if (canCreate && hasMissions) {
    primary = (
      <Button onClick={() => openCreate()} className="pointer-coarse:h-11">
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {t`Create objective`}
      </Button>
    );
  } else if (canCreate && hasMissions === false) {
    primary = canEditMissions ? (
      <Button onClick={() => aboutOverlay.open("mission")} className="pointer-coarse:h-11">
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {t`Add mission`}
      </Button>
    ) : (
      <StatusBadge tone="neutral">{t`No missions`}</StatusBadge>
    );
  } else if (permissionsPending) {
    primary = <div aria-hidden="true" className="h-9 w-36 pointer-coarse:h-11" />;
  }

  const exportFile = useExportObjectivesFile(divisionId, year);
  const moreMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            aria-label={t`More`}
            aria-busy={exportFile.pending || undefined}
            className="pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canManage === true ? (
          <DropdownMenuItem
            render={
              <Link to="/division/import" search={{ year: year === thisYear ? undefined : year }} />
            }
          >
            <FileSpreadsheetIcon aria-hidden="true" />
            {t`Import from Excel`}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={() => void exportFile.run()}>
          <DownloadIcon aria-hidden="true" />
          {t`Export Excel`}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const missionOptions = [
    ...(division?.missions ?? []),
    ...(summaryQuery.data?.items.map((i) => i.mission).filter(isArchivedMission) ?? []),
  ].map((m) => ({ value: m.id, label: missionLabel(i18n, m) }));

  const columns: DataTableColumn<Objective>[] = [
    {
      id: "name",
      header: t`Objective`,
      rowHeader: true,
      cell: (o) => <ObjectiveLink objective={o} />,
    },
    {
      id: "achievement",
      header: t`Achievement`,
      width: "12rem",
      cell: (o) => <Achievement objective={o} />,
    },
    {
      id: "risk",
      header: t`Risk`,
      width: "10rem",
      skeletonWidth: "5rem",
      cell: (o) => <ObjectiveRisk objective={o} />,
    },
    {
      id: "kpis",
      header: t`KPIs`,
      width: "6rem",
      skeletonWidth: "4rem",
      cell: (o) => <KpiCountNumber objective={o} />,
    },
    ...(canManage !== false
      ? [
          {
            id: "actions",
            header: t`Actions`,
            width: "4rem",
            headerHidden: true,
            align: "end" as const,
            skeletonWidth: "2rem",
            cell: actions,
          },
        ]
      : []),
  ];
  const table = (caption: string, query: ListQueryState<Objective>) => (
    <DataTable<Objective>
      caption={caption}
      errorTitle={t`Objectives couldn’t be loaded`}
      query={query}
      getRowKey={(o) => o.id}
      rowClassName="h-14"
      skeletonRows={2}
      cardSkeletonClassName="h-[7.5rem]"
      columns={columns}
      cardsBelow="container"
      renderCard={(o) => <ObjectiveCard objective={o} actions={actions(o)} />}
      empty={null}
    />
  );

  const filtered = Boolean(search.risk || search.mission);
  const failed = objectivesQuery.error ?? summaryQuery.error;
  const noMissionsYet = (
    <EmptyState
      kind="no-data"
      title={t`No missions yet`}
      action={
        canCreate && canEditMissions ? (
          <Button
            variant="outline"
            onClick={() => aboutOverlay.open("mission")}
            className="pointer-coarse:h-11"
          >
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {t`Add mission`}
          </Button>
        ) : undefined
      }
    />
  );
  let body: ReactNode;
  if (onMap) {
    const objectives = objectivesQuery.data ? flattenPages(objectivesQuery.data) : undefined;
    body =
      objectivesQuery.error && !objectivesQuery.data ? (
        <ErrorState
          error={objectivesQuery.error}
          title={t`Objectives couldn’t be loaded`}
          onRetry={() => void objectivesQuery.refetch()}
        />
      ) : !division || !objectives ? (
        <div aria-hidden="true" className={mapHeightClass}>
          <SkeletonBlock className="size-full rounded-xl" />
          <LoadingStatus />
        </div>
      ) : division.missions.length === 0 && objectives.length === 0 ? (
        noMissionsYet
      ) : (
        <>
          <DivisionGoalMapEntry
            division={division}
            year={year}
            objectives={objectives}
            canAddMission={canEditMissions}
            canAddObjective={canCreate === true}
            onAddMission={() => aboutOverlay.open("mission")}
            onAddObjective={openCreate}
            className={mapHeightClass}
          />
          <LoadMoreButton
            hasNextPage={objectivesQuery.hasNextPage}
            isFetchingNextPage={objectivesQuery.isFetchingNextPage}
            fetchNextPage={objectivesQuery.fetchNextPage}
          >
            {t`Load more objectives`}
          </LoadMoreButton>
        </>
      );
  } else if (failed && !(objectivesQuery.data && summaryQuery.data)) {
    body = (
      <ErrorState
        error={failed}
        title={t`Objectives couldn’t be loaded`}
        onRetry={() => {
          if (objectivesQuery.isError) void objectivesQuery.refetch();
          if (summaryQuery.isError) void summaryQuery.refetch();
        }}
      />
    );
  } else if (!objectivesQuery.data || !summaryQuery.data) {
    body = (
      <>
        {[0, 1].map((i) => (
          <div key={i} aria-hidden="true" className="grid gap-3">
            <SkeletonBlock className="h-6 w-64 max-w-full rounded-md" />
            <SkeletonBlock className="h-6 w-80 max-w-full rounded-md" />
            {table("", pendingQuery)}
          </div>
        ))}
        <LoadingStatus />
      </>
    );
  } else {
    const groups = buildGroups(summaryQuery.data.items, flattenPages(objectivesQuery.data), {
      missionId: search.mission,
      risk: Boolean(search.risk),
    });
    body =
      groups.length === 0 ? (
        filtered ? (
          <EmptyState
            kind="no-results"
            onClearFilters={() => list.clearFilters(["risk", "mission"])}
          />
        ) : (
          noMissionsYet
        )
      ) : (
        <>
          {groups.map((g) => (
            <MissionGroupSection
              key={g.mission.id}
              group={g}
              riskFilter={search.risk}
              filtered={filtered}
              collapsed={groupFolds.isCollapsed(g.mission.id)}
              onToggle={() => groupFolds.toggle(g.mission.id)}
              table={(caption) => table(caption, staticQuery(g.objectives))}
            />
          ))}
          <LoadMoreButton
            hasNextPage={objectivesQuery.hasNextPage}
            isFetchingNextPage={objectivesQuery.isFetchingNextPage}
            fetchNextPage={objectivesQuery.fetchNextPage}
          >
            {t`Load more objectives`}
          </LoadMoreButton>
        </>
      );
  }

  const yearField = (
    <SelectField
      label={t`Year`}
      numeric
      className="w-28"
      value={String(year)}
      options={yearOptions(year).map((y) => ({ value: String(y), label: String(y) }))}
      onChange={(value) => {
        const next = value ? Number(value) : thisYear;
        void navigate({
          search: (prev) => ({
            ...prev,
            year: next === thisYear ? undefined : next,
            mission: undefined,
            cursor: undefined,
          }),
        });
      }}
    />
  );

  return (
    <section aria-labelledby="objectives-heading" className="grid grid-cols-1 gap-4">
      <h2 id="objectives-heading" className="sr-only">
        <Trans>
          Objectives <span className="font-numeric tabular-nums">{year}</span>
        </Trans>
      </h2>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <FilterLabels hidden>
          <div className="flex flex-wrap items-end gap-3 max-md:w-full">
            <DivisionViewSwitch view={view} />
            {onMap ? (
              yearField
            ) : (
              <CollapsibleFilters
                label={t`Filter objectives`}
                activeCount={[search.mission, search.risk].filter(Boolean).length}
                className="max-md:w-full md:flex md:flex-wrap md:items-end"
                search={yearField}
              >
                {!division || missionOptions.length > 0 || search.mission ? (
                  <SelectField
                    label={t`Mission`}
                    searchable
                    className="md:w-56 md:max-w-full"
                    value={search.mission}
                    allLabel={t`All missions`}
                    loading={!division || summaryQuery.isPending}
                    options={missionOptions}
                    onChange={(value) => list.setFilters({ mission: value })}
                  />
                ) : null}
                <SelectField
                  label={t`Risk`}
                  className="md:w-40 md:max-w-full"
                  value={search.risk}
                  allLabel={t`All risks`}
                  options={riskOptions.map((value) => ({
                    value,
                    label: i18n._(riskStatusLabels[value]),
                  }))}
                  onChange={(value) => list.setFilters({ risk: value })}
                />
              </CollapsibleFilters>
            )}
          </div>
        </FilterLabels>
        <div className="flex flex-wrap items-center gap-2">
          {canCreate === false ? (
            <StatusBadge tone="neutral" icon={LockIcon}>
              {year < thisYear ? t`Closed year · View only` : t`View only`}
            </StatusBadge>
          ) : null}
          <ReadingGuide
            topics={["achievement", "risk", "time-elapsed"]}
            year={year}
            elapsedPercent={year > thisYear ? null : elapsed}
          />
          {primary}
          {moreMenu}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6">{body}</div>
      {dialogMounted ? (
        <Suspense fallback={null}>
          <ObjectiveDialog
            open={dialogOpen}
            onClose={(options) =>
              shownCreate ? newOverlay.close(options) : editOverlay.close(options)
            }
            objectiveId={shownCreate ? undefined : shownEditId}
            divisionId={divisionId}
            year={year}
            missionId={createMissionId ?? (onMap ? undefined : search.mission)}
          />
        </Suspense>
      ) : null}
      {deleteMounted && toDelete ? (
        <Suspense fallback={null}>
          <DeleteDialog
            key={toDelete.seq}
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title={t`Delete objective “${deleteName}”?`}
            description={
              toDelete.objective.kpis.length > 0
                ? t`Delete its KPIs first.`
                : t`This can’t be undone.`
            }
            confirmLabel={t`Delete objective`}
            onConfirm={async () => {
              await del.remove(toDelete.objective);
              toast.add({ type: "success", title: t`Objective deleted` });
            }}
          />
        </Suspense>
      ) : null}
    </section>
  );
}

function MissionGroupSection({
  group,
  riskFilter,
  filtered,
  collapsed,
  onToggle,
  table,
}: {
  group: MissionGroup;
  riskFilter: RiskStatus | undefined;
  filtered: boolean;
  collapsed: boolean;
  onToggle: () => void;
  table: (caption: string) => ReactNode;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const { mission, summary } = group;
  const headingId = `mission-${mission.id}-heading`;
  const panelId = `mission-${mission.id}-objectives`;
  const hasObjectives = group.objectives.length > 0;
  const number = mission.number;
  const text = mission.text;
  const count = summary?.objective_count ?? group.objectives.length;
  const risk = summary?.objective_risk;
  const matching = riskFilter && risk ? risk[riskFilter] : undefined;
  const partOfWhole = (part: number, whole: number) => {
    const partText = format.number(part);
    const wholeText = format.number(whole);
    return t`${partText} of ${wholeText}`;
  };
  const measured = summary?.measured_kpi_count ?? 0;
  const scored = summary?.scored_kpi_count ?? 0;
  const achievement = summary?.achievement ?? null;
  const caption = number === null ? t`Objectives of ${text}` : t`Objectives of mission ${number}`;
  const missionTitle =
    number === null ? (
      text
    ) : (
      <>
        <span className="font-numeric tabular-nums">{t`Mission ${number}`}</span>
        {" · "}
        {text}
      </>
    );
  const late = riskFilter === undefined ? (risk?.late ?? 0) : 0;
  const atRisk = riskFilter === undefined ? (risk?.at_risk ?? 0) : 0;
  const countText = format.number(count);
  const lateText = format.number(late);
  const atRiskText = format.number(atRisk);
  const measuredText = partOfWhole(measured, scored);
  const filterLink = (status: RiskStatus) =>
    ({
      to: "/division",
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        risk: status,
        mission: mission.id,
        cursor: undefined,
      }),
    }) as const;
  const riskLinkClass =
    "inline-flex min-h-6 items-center gap-1 rounded-sm font-medium underline underline-offset-4 hover:decoration-2 pointer-coarse:min-h-11";
  const value = (v: ReactNode) => (
    <span className="font-numeric font-medium text-foreground tabular-nums">{v}</span>
  );
  return (
    <section aria-labelledby={headingId} className="grid grid-cols-1 gap-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3
          id={headingId}
          className="font-heading text-base font-semibold [overflow-wrap:anywhere]"
        >
          {hasObjectives ? (
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-controls={panelId}
              onClick={onToggle}
              className="-ms-1 inline-flex min-h-6 items-start gap-1 rounded-md px-1 text-start hover:bg-muted pointer-coarse:min-h-11 pointer-coarse:items-center"
            >
              <ChevronRightIcon
                aria-hidden="true"
                className={cn(
                  "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none pointer-coarse:mt-0",
                  !collapsed && "rotate-90",
                )}
              />
              <span>{missionTitle}</span>
            </button>
          ) : (
            missionTitle
          )}
        </h3>
        {number === null ? (
          <StatusBadge tone="neutral" icon={ArchiveIcon}>
            {t`Archived`}
          </StatusBadge>
        ) : null}
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {filtered || (late === 0 && atRisk === 0) ? (
          <span>
            {t`Objectives`}{" "}
            {value(matching === undefined ? format.number(count) : partOfWhole(matching, count))}
          </span>
        ) : null}
        {count > 0 ? (
          <span>
            {t`Achievement`} {value(achievement === null ? "–" : format.percent(achievement))}
            {achievement !== null && measured < scored ? (
              <>
                {" · "}
                <span className="font-numeric tabular-nums">
                  {t`Measured KPIs ${measuredText}`}
                </span>
              </>
            ) : null}
          </span>
        ) : null}
        {late > 0 ? (
          <Link {...filterLink("late")} className={cn(riskLinkClass, "text-status-late")}>
            <ClockIcon aria-hidden="true" className="size-3.5" />
            {t`${lateText} of ${countText} late`}
          </Link>
        ) : null}
        {atRisk > 0 ? (
          <Link {...filterLink("at_risk")} className={cn(riskLinkClass, "text-status-at-risk")}>
            <AlertTriangleIcon aria-hidden="true" className="size-3.5" />
            {t`${atRiskText} of ${countText} at risk`}
          </Link>
        ) : null}
      </p>
      {hasObjectives && !collapsed ? <div id={panelId}>{table(caption)}</div> : null}
    </section>
  );
}
