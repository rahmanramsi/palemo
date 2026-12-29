import { plural } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { LockIcon, PencilIcon, PlusIcon } from "lucide-react";
import { Suspense, useRef, useState, type ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import type { Mission } from "@/api/generated/model/mission";
import type { Objective } from "@/api/generated/model/objective";
import type { RiskStatus } from "@/api/generated/model/riskStatus";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { DivisionViewSwitch } from "@/features/objectives/components/division-view-switch";
import { MissionSection } from "@/features/objectives/components/mission-section";
import { ObjectiveRowActions } from "@/features/objectives/components/objective-row-actions";
import { ObjectiveTable } from "@/features/objectives/components/objective-table";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { DivisionGoalMapEntry } from "@/features/objectives/goal-map/lazy";
import { missionGroups, withAddedObjective, yearCounts } from "@/features/objectives/mission-list";
import {
  isArchivedMission,
  missionLabel,
  MISSIONS_MAX,
  useMissionSummary,
} from "@/features/objectives/missions";
import { useDeleteObjective } from "@/features/objectives/mutations";
import { useAddedObjective, useDivisionObjectivesByMission } from "@/features/objectives/queries";
import { useAddedRow } from "@/features/objectives/use-added-row";
import { currentYear } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { cardClass } from "@/shared/components/card";
import { ListToolbar, type ToolbarFilter } from "@/shared/data-table/list-toolbar";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { StatusBadge } from "@/shared/display/status-badge";
import { FilterCheckbox } from "@/shared/data-table/filter-checkbox";
import { SelectField } from "@/shared/forms/select-field";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const ObjectiveDialog = lazyWithRetry(
  () => import("@/features/objectives/components/objective-dialog"),
);
const DeleteDialog = lazyWithRetry(() => import("@/features/objectives/components/delete-dialog"));

const routeApi = getRouteApi("/_app/division/");
const mapHeightClass = "h-[min(72svh,44rem)] min-h-80";

function ListSkeleton() {
  return (
    <>
      {[0, 1, 2].map((section) => (
        <div key={section} aria-hidden="true" className={cardClass}>
          <div className="flex h-12 items-center px-4">
            <SkeletonBlock className="h-5 w-96 max-w-full rounded-md" />
          </div>
          {[0, 1].map((row) => (
            <div key={row} className="flex h-11 items-center border-t">
              <SkeletonBlock className="ms-10 h-4 w-56 max-w-[70%] rounded-md" />
            </div>
          ))}
        </div>
      ))}
      <LoadingStatus />
    </>
  );
}

function useObjectiveFilter({
  missions,
  missionId,
  late,
}: {
  missions: readonly Mission[];
  missionId: string | undefined;
  late: boolean;
}): ToolbarFilter {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const list = useListSearch();
  const mission = missions.find((m) => m.id === missionId);
  return {
    title: t`Filter objectives`,
    chips: [
      ...(missionId
        ? [
            {
              key: "mission",
              name: t`Mission`,
              value: mission ? missionLabel(i18n, mission) : t`Unknown`,
            },
          ]
        : []),
      ...(late ? [{ key: "risk", value: t`Late` }] : []),
    ],
    fields: (
      <>
        <SelectField
          label={t`Mission`}
          searchable
          value={missionId}
          allLabel={t`All missions`}
          options={missions.map((m) => ({ value: m.id, label: missionLabel(i18n, m) }))}
          onChange={(value) => list.setFilters({ mission: value })}
        />
        <FilterCheckbox
          label={t`Late`}
          checked={late}
          onChange={(checked) => list.setFilters({ risk: checked ? "late" : undefined })}
        />
      </>
    ),
  };
}

function toggled(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}

export function DivisionObjectives({
  division,
  divisionId,
  year,
  canCreate,
  canManage,
  canEditMissions,
}: {
  division: Division | undefined;
  divisionId: string;
  year: number;
  canCreate: boolean | undefined;
  canManage: boolean | undefined;
  canEditMissions: boolean;
}) {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const navigate = useNavigate();
  const list = useListSearch();
  const thisYear = currentYear();
  const summaryQuery = useMissionSummary(divisionId, year);
  const objectiveCount = summaryQuery.data
    ? yearCounts(summaryQuery.data.items).objectives
    : year === thisYear
      ? division?.objective_count
      : undefined;
  const hasObjectives = objectiveCount !== 0;
  const onMap = search.view === "map" && hasObjectives;
  const risk = hasObjectives && !onMap ? search.risk : undefined;
  const late = risk === "late";
  const missionId = hasObjectives && !onMap ? search.mission : undefined;
  const objectivesQuery = useDivisionObjectivesByMission({ divisionId, year, risk, missionId });

  const listRef = useRef<HTMLDivElement>(null);
  const [openObjectives, setOpenObjectives] = useState<ReadonlySet<string>>(new Set());
  const added = useAddedRow(listRef, (id) => setOpenObjectives((prev) => new Set(prev).add(id)));
  const loaded = objectivesQuery.data ? flattenPages(objectivesQuery.data) : undefined;
  const addedElsewhere =
    added &&
    loaded &&
    objectivesQuery.hasNextPage &&
    !loaded.some((o) => o.id === added.objectiveId)
      ? added.objectiveId
      : undefined;
  const addedObjective = useAddedObjective(addedElsewhere).data;
  const belongsHere =
    addedObjective?.division_id === divisionId &&
    addedObjective.year === year &&
    (!risk || addedObjective.risk_status === risk) &&
    (!missionId || addedObjective.mission.id === missionId);

  const newOverlay = useOverlayParam("new");
  const editOverlay = useOverlayParam("edit");
  const aboutOverlay = useOverlayParam("about");
  const editMissionOverlay = useOverlayParam("editMission");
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
  const openCreate = (forMission?: string) => {
    setCreateMissionId(forMission);
    newOverlay.open("objective");
  };
  const returnToList = (objective: Objective) =>
    void navigate({
      to: "/division",
      search: {
        year: objective.year,
        from: search.from,
      },
      state: { divisionListAdded: { objectiveId: objective.id, kpiId: null } },
      replace: true,
      resetScroll: false,
    });

  const del = useDeleteObjective();
  const [toDelete, setToDelete] = useState<{ objective: Objective; seq: number } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteMounted = useMountAfterFirstOpen(deleteOpen);
  const deleteName = toDelete?.objective.name ?? "";
  const kpiCount = toDelete?.objective.kpis.length ?? 0;
  const actions = (o: Objective) => (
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
  );

  const loadMore = (
    <LoadMoreButton
      hasNextPage={objectivesQuery.hasNextPage}
      isFetchingNextPage={objectivesQuery.isFetchingNextPage}
      fetchNextPage={objectivesQuery.fetchNextPage}
    >
      {t`Load more objectives`}
    </LoadMoreButton>
  );
  const addMission = (
    <Button
      type="button"
      variant="outline"
      className="pointer-coarse:h-11"
      disabled={(division?.missions.length ?? 0) >= MISSIONS_MAX}
      onClick={() => aboutOverlay.open("mission")}
    >
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Add mission`}
    </Button>
  );
  const failed = objectivesQuery.error ?? summaryQuery.error;

  let body: ReactNode;
  if (failed && !(loaded && summaryQuery.data)) {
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
  } else if (!division || !loaded || !summaryQuery.data) {
    body = onMap ? (
      <div aria-hidden="true" className={mapHeightClass}>
        <SkeletonBlock className="size-full rounded-xl" />
        <LoadingStatus />
      </div>
    ) : (
      <ListSkeleton />
    );
  } else if (onMap) {
    body = (
      <>
        <DivisionGoalMapEntry
          division={division}
          year={year}
          objectives={loaded}
          canAddMission={canEditMissions}
          canAddObjective={canCreate === true}
          onAddMission={() => aboutOverlay.open("mission")}
          onAddObjective={openCreate}
          className={mapHeightClass}
        />
        {loadMore}
      </>
    );
  } else {
    const groups = missionGroups(
      summaryQuery.data.items,
      withAddedObjective(loaded, belongsHere ? addedObjective : undefined),
      { missionId, late },
    );
    const filtered = late || missionId !== undefined;
    body =
      groups.length > 0 ? (
        <>
          {groups.map((group) => {
            const { mission, objectives } = group;
            const { number, text } = mission;
            const active = !isArchivedMission(mission);
            return (
              <MissionSection
                key={mission.id}
                group={group}
                lateOnly={late}
                onEdit={
                  canEditMissions && active ? () => editMissionOverlay.open(mission.id) : undefined
                }
                onAddObjective={
                  canCreate === true && active ? () => openCreate(mission.id) : undefined
                }
              >
                {objectives.length > 0 ? (
                  <ObjectiveTable
                    caption={
                      number === null
                        ? t`Objectives of ${text}`
                        : t`Objectives of mission ${number}`
                    }
                    objectives={objectives}
                    year={year}
                    isOpen={(id) => openObjectives.has(id)}
                    onToggle={(id) => setOpenObjectives((prev) => toggled(prev, id))}
                    actions={canManage === true ? actions : undefined}
                  />
                ) : null}
              </MissionSection>
            );
          })}
          {loadMore}
          {canEditMissions ? (
            <div className="flex flex-wrap items-center gap-2">
              {addMission}
              <Button
                type="button"
                variant="ghost"
                className="pointer-coarse:h-11"
                onClick={() => aboutOverlay.open("vision")}
              >
                <PencilIcon aria-hidden="true" data-icon="inline-start" />
                {t`Edit vision and missions`}
              </Button>
            </div>
          ) : null}
        </>
      ) : filtered ? (
        <EmptyState
          kind="no-results"
          onClearFilters={() => list.clearFilters(["risk", "mission"])}
        />
      ) : (
        <EmptyState
          kind="no-data"
          title={t`No missions yet`}
          action={canEditMissions ? addMission : undefined}
        />
      );
  }

  const closedYear = canManage === true && year < thisYear;
  const filterMissions = [
    ...(division?.missions ?? []),
    ...(summaryQuery.data?.items.map((i) => i.mission).filter(isArchivedMission) ?? []),
  ];
  const filter = useObjectiveFilter({ missions: filterMissions, missionId, late });
  return (
    <section aria-labelledby="objectives-heading" className="grid grid-cols-1 gap-3">
      <h2 id="objectives-heading" className="sr-only">
        <Trans>
          Objectives <span className="font-numeric tabular-nums">{year}</span>
        </Trans>
      </h2>
      {hasObjectives || closedYear ? (
        <ListToolbar
          label={t`Filter objectives`}
          leading={
            <>
              {hasObjectives ? <DivisionViewSwitch view={onMap ? "map" : "list"} /> : null}
              {closedYear ? (
                <StatusBadge tone="neutral" icon={LockIcon}>
                  {t`Closed year · View only`}
                </StatusBadge>
              ) : null}
            </>
          }
          help={
            hasObjectives ? (
              <ReadingGuide topics={year < thisYear ? ["achievement", "late"] : ["achievement"]} />
            ) : null
          }
          filter={hasObjectives && !onMap ? filter : undefined}
        />
      ) : null}
      <div
        key={hasObjectives ? "filled" : "empty"}
        ref={listRef}
        className="@container/missions grid grid-cols-1 gap-3"
      >
        {body}
      </div>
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
            missionId={createMissionId ?? missionId}
            onCreated={onMap ? undefined : returnToList}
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
              kpiCount > 0
                ? plural(kpiCount, { one: "Still has # KPI", other: "Still has # KPIs" })
                : t`Can’t be undone`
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
