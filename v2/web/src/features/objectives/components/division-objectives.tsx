// Objectives of one division and year (J-V0, J-V0b), grouped by mission (PLAN §4, owner decision
// 2026-12-12): one group per active mission in order (also when it has no objective, so gaps
// show), then archived missions that still have objectives this year, marked "Archived". Group
// headers come from GET /divisions/{id}/mission-summary (count, achievement, risk); the rows from
// one objectives list of 100 per page ("Load more objectives"), not one request per mission.
// Filters in the URL: year, mission, risk. Create/edit in a responsive dialog (URL-driven), delete
// with confirmation. Without an active mission, "Create objective" becomes "Add mission".
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangleIcon,
  ArchiveIcon,
  CheckIcon,
  ClockIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  LockIcon,
  MinusIcon,
  PlusIcon,
} from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import type { Mission } from "@/api/generated/model/mission";
import type { MissionSummaryItem } from "@/api/generated/model/missionSummaryItem";
import type { Objective } from "@/api/generated/model/objective";
import { Button, buttonVariants } from "@/components/ui/button";
import { useExportObjectivesFile } from "@/features/objective-import/export";
import { toast } from "@/components/ui/toast-manager";
import {
  Achievement,
  KpiCount,
  ObjectiveCard,
  ObjectiveLink,
  ObjectiveRisk,
} from "@/features/objectives/components/objective-cells";
import { ObjectiveRowActions } from "@/features/objectives/components/objective-row-actions";
import { isArchivedMission, missionLabel, useMissionSummary } from "@/features/objectives/missions";
import { useDeleteObjective } from "@/features/objectives/mutations";
import { useDivisionObjectivesByMission } from "@/features/objectives/queries";
import { currentYear, yearElapsedPercent, yearOptions } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { DataTable } from "@/shared/data-table/data-table";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import type { DataTableColumn, ListQueryState } from "@/shared/data-table/types";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { CappedAchievementHelp } from "@/shared/display/capped-achievement-help";
import { LabelValue } from "@/shared/display/help-popover";
import { RiskHeader, RiskHelp } from "@/shared/display/risk-help";
import { riskStatusLabels, StatusBadge } from "@/shared/display/status-badge";
import { SelectField } from "@/shared/forms/select-field";
import { useFormat } from "@/shared/lib/format";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const ObjectiveDialog = lazyWithRetry(
  () => import("@/features/objectives/components/objective-dialog"),
);
const DeleteDialog = lazyWithRetry(() => import("@/features/objectives/components/delete-dialog"));

const routeApi = getRouteApi("/_app/division/");
const riskOptions = ["late", "at_risk", "on_track", "not_measured"] as const;

type MissionGroup = {
  mission: Mission;
  /** Summary of the whole year (not narrowed by the risk filter); null if the summary lacks it. */
  summary: MissionSummaryItem | null;
  objectives: Objective[];
};

/** Summary groups in their order, each with its loaded objectives (see file comment). */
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
  // An objective whose mission the summary doesn't list (changed between the two requests).
  const known = new Set(groups.map((g) => g.mission.id));
  for (const o of objectives) {
    if (known.has(o.mission.id)) continue;
    known.add(o.mission.id);
    groups.push({ mission: o.mission, summary: null, objectives: byMission.get(o.mission.id)! });
  }
  return groups.filter(
    (g) =>
      (!filters.missionId || g.mission.id === filters.missionId) &&
      // Filtered by risk: only missions with matching objectives.
      (!filters.risk || g.objectives.length > 0),
  );
}

/** A loaded group's rows for DataTable (no paging inside a group). */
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
  /** "Create objective"; undefined while the division's permissions are unknown (no controls, no note). */
  canCreate: boolean | undefined;
  /** Row actions column (each row shows only what its `permissions` allow). */
  canManage: boolean | undefined;
  /** Vision and missions (`Division.permissions.can_edit`): "Add mission" without missions. */
  canEditMissions: boolean;
  /** The division (and so `canCreate`) is still loading: reserve the button's place (no CLS). */
  permissionsPending?: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const search = routeApi.useSearch();
  const { i18n } = useLinguiRuntime();
  const list = useListSearch();
  const navigate = useNavigate({ from: "/division/" });
  const objectivesQuery = useDivisionObjectivesByMission({
    divisionId,
    year,
    risk: search.risk,
    missionId: search.mission,
  });
  const summaryQuery = useMissionSummary(divisionId, year);
  const newOverlay = useOverlayParam("new");
  const editOverlay = useOverlayParam("edit");
  const aboutOverlay = useOverlayParam("about");
  const createOpen = newOverlay.value === "objective";
  const editId = editOverlay.value;
  const dialogOpen =
    (canCreate === true && createOpen) || (canManage === true && editId !== undefined);
  const dialogMounted = useMountAfterFirstOpen(dialogOpen);
  // Keep the last edited id while the dialog animates closed.
  const [shownEditId, setShownEditId] = useState(editId);
  if (editId !== undefined && editId !== shownEditId) setShownEditId(editId);
  const [shownCreate, setShownCreate] = useState(createOpen);
  if (dialogOpen && createOpen !== shownCreate) setShownCreate(createOpen);
  // "Create objective" of an empty mission group: that mission is preselected in the form.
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

  // The view's one primary (W-31): create an objective, or first add a mission when there is none.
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
    // Empty reserved space, not a skeleton: D-25 never draws buttons (F-r5-011).
    primary = <div aria-hidden="true" className="h-9 w-36 pointer-coarse:h-11" />;
  }

  // Header actions next to the primary (contract-web.md §D): "Import from Excel" for whoever may
  // create objectives in the division (any year: the API answers `objective_year_closed` for a
  // closed one), "Export Excel" for every reader of the division's objectives.
  const exportFile = useExportObjectivesFile(divisionId, year);
  const importAction =
    canManage === true ? (
      <Link
        to="/division/import"
        search={{ division: divisionId, year: year === thisYear ? undefined : year }}
        className={buttonVariants({ variant: "outline", className: "pointer-coarse:h-11" })}
      >
        <FileSpreadsheetIcon aria-hidden="true" data-icon="inline-start" />
        {t`Import from Excel`}
      </Link>
    ) : null;
  const exportAction = (
    <Button
      variant="outline"
      onClick={() => void exportFile.run()}
      aria-busy={exportFile.pending || undefined}
      className="pointer-coarse:h-11"
    >
      <DownloadIcon aria-hidden="true" data-icon="inline-start" />
      {t`Export Excel`}
    </Button>
  );

  // Mission filter: active missions in order, then archived ones that have objectives this year.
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
      // Aggregate of capped KPI achievements (owner decision item 2).
      header: (
        <span className="inline-flex items-center gap-1">
          {t`Achievement`}
          <CappedAchievementHelp />
        </span>
      ),
      width: "12rem",
      cell: (o) => <Achievement objective={o} />,
    },
    {
      id: "risk",
      header: <RiskHeader />,
      // The longest en/id risk label ("Not measured yet") on one line (F-r8-017).
      width: "10rem",
      skeletonWidth: "5rem",
      cell: (o) => <ObjectiveRisk objective={o} />,
    },
    {
      id: "kpis",
      header: t`KPIs`,
      width: "9rem",
      skeletonWidth: "6rem",
      cell: (o) => <KpiCount objective={o} />,
    },
    // Reserved while the permissions load (cells stay empty), so the columns don't shift.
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
      renderCard={(o) => <ObjectiveCard objective={o} actions={actions(o)} />}
      empty={null}
    />
  );

  const filtered = Boolean(search.risk || search.mission);
  const failed = objectivesQuery.error ?? summaryQuery.error;
  let body: ReactNode;
  if (failed && !(objectivesQuery.data && summaryQuery.data)) {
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
    // Two group placeholders the size of a loaded group (heading, summary chips, rows): D-25.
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
          <EmptyState
            kind="no-data"
            title={t`No missions yet`}
            // Secondary here: the header's "Add mission" is the view's one primary (W-31).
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
        )
      ) : (
        <>
          {groups.map((g) => (
            <MissionGroupSection
              key={g.mission.id}
              group={g}
              table={(caption) => table(caption, staticQuery(g.objectives))}
              // Objectives can be added only to an active mission (the form lists active ones).
              onCreate={
                canCreate && !isArchivedMission(g.mission)
                  ? () => openCreate(g.mission.id)
                  : undefined
              }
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

  return (
    <section aria-labelledby="objectives-heading" className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="objectives-heading" className="font-heading text-lg font-semibold">
            <Trans>
              Objectives <span className="font-numeric tabular-nums">{year}</span>
            </Trans>
          </h2>
          <div className="flex min-h-6 flex-wrap items-center gap-2">
            <LabelValue label={t`Year elapsed`} value={format.percent(elapsed)} />
            {canCreate === false ? (
              <StatusBadge tone="neutral" icon={LockIcon}>
                {year < thisYear ? t`Closed year · View only` : t`View only`}
              </StatusBadge>
            ) : null}
            {/* The table's Risk header has the "?" at md+; the cards need their own (F-r5-024). */}
            <RiskHelp className="md:hidden" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {primary}
          {importAction}
          {exportAction}
        </div>
      </div>
      {/* Year filters this list only, so it sits with Mission and Risk here, not in the division
          header (F-r3-010: it did nothing on the Members page). */}
      <div className="flex flex-wrap items-end gap-3">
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
                // Archived missions of another year may not exist there.
                mission: undefined,
                cursor: undefined,
              }),
            });
          }}
        />
        {/* No mission at all: nothing to filter by (kept while loading, no CLS; an old `?mission=` still shows). */}
        {!division || missionOptions.length > 0 || search.mission ? (
          <SelectField
            label={t`Mission`}
            searchable
            className="w-72 max-w-full"
            value={search.mission}
            allLabel={t`All missions`}
            loading={!division || summaryQuery.isPending}
            options={missionOptions}
            onChange={(value) => list.setFilters({ mission: value })}
          />
        ) : null}
        <SelectField
          label={t`Risk`}
          className="w-48 max-w-full"
          value={search.risk}
          allLabel={t`All risks`}
          options={riskOptions.map((value) => ({ value, label: i18n._(riskStatusLabels[value]) }))}
          onChange={(value) => list.setFilters({ risk: value })}
        />
      </div>
      <div className="grid gap-8">{body}</div>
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
            missionId={createMissionId ?? search.mission}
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

/** One mission: heading "Mission n · text" (or text + "Archived"), its summary, its objectives. */
function MissionGroupSection({
  group,
  table,
  onCreate,
}: {
  group: MissionGroup;
  table: (caption: string) => ReactNode;
  /** "Create objective" in an empty group (undefined: not allowed or archived mission). */
  onCreate?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const { mission, summary } = group;
  const headingId = `mission-${mission.id}-heading`;
  const number = mission.number;
  const text = mission.text;
  const count = summary?.objective_count ?? group.objectives.length;
  // Counts of the whole year from the summary (`RiskCounts`, incl. `not_measured`), the same
  // `risk_status` the rows show. Same plural messages as the KPI counts (KpiCount).
  const risk = summary?.objective_risk;
  const late = risk?.late ?? 0;
  const atRisk = risk?.at_risk ?? 0;
  const onTrack = risk?.on_track ?? 0;
  const notMeasured = risk?.not_measured ?? 0;
  const achievement = summary?.achievement ?? null;
  const caption = number === null ? t`Objectives of ${text}` : t`Objectives of mission ${number}`;
  return (
    <section aria-labelledby={headingId} className="grid gap-3">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3
            id={headingId}
            className="font-heading text-base font-semibold [overflow-wrap:anywhere]"
          >
            {number === null ? (
              text
            ) : (
              <>
                <span className="font-numeric tabular-nums">{t`Mission ${number}`}</span>
                {" · "}
                {text}
              </>
            )}
          </h3>
          {number === null ? (
            <StatusBadge tone="neutral" icon={ArchiveIcon}>
              {t`Archived`}
            </StatusBadge>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LabelValue label={t`Objectives`} value={format.number(count)} />
          <span className="inline-flex items-center gap-1">
            <LabelValue
              label={t`Achievement`}
              value={achievement === null ? "–" : format.percent(achievement)}
            />
            <CappedAchievementHelp />
          </span>
          {/* Risk counts as the risk badges' icon + color + word (W-35). */}
          {late > 0 ? (
            <StatusBadge tone="late" icon={ClockIcon}>
              <Plural value={late} one="# late" other="# late" />
            </StatusBadge>
          ) : null}
          {atRisk > 0 ? (
            <StatusBadge tone="at_risk" icon={AlertTriangleIcon}>
              <Plural value={atRisk} one="# at risk" other="# at risk" />
            </StatusBadge>
          ) : null}
          {onTrack > 0 ? (
            <StatusBadge tone="on_track" icon={CheckIcon}>
              <Plural value={onTrack} one="# on track" other="# on track" />
            </StatusBadge>
          ) : null}
          {notMeasured > 0 ? (
            <StatusBadge tone="neutral" icon={MinusIcon}>
              <Plural value={notMeasured} one="# not measured yet" other="# not measured yet" />
            </StatusBadge>
          ) : null}
        </div>
      </div>
      {group.objectives.length > 0 ? (
        table(caption)
      ) : count === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
          <span>{t`No objectives`}</span>
          {onCreate ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onCreate}
              className="pointer-coarse:h-11"
              // Names the mission for screen readers: every empty group has this button.
              aria-label={
                number === null
                  ? t`Create objective for ${text}`
                  : t`Create objective for mission ${number}`
              }
            >
              <PlusIcon aria-hidden="true" data-icon="inline-start" />
              {t`Create objective`}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
