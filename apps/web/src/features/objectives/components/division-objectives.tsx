import { Trans, useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import type { Division } from "@/api/generated/model/division";
import { GoalList, useGoalListLink } from "@/features/objectives/components/goal-list";
import { MissionReader } from "@/features/objectives/components/mission-reader";
import { useObjectiveDialogs } from "@/features/objectives/components/objective-dialogs";
import { DivisionGoalMapEntry, GoalMapFallback } from "@/features/objectives/goal-map/lazy";
import { useAddedKpi } from "@/features/objectives/use-added-kpi";
import type { DivisionGoals } from "@/features/objectives/use-division-goals";
import { ErrorState } from "@/shared/async/error-state";
import { LoadMoreButton } from "@/shared/data-table/load-more";
import { ReaderPending } from "@/shared/list-reader/reader-parts";
import { useOverlayParam } from "@/shared/overlays/use-overlay-param";

const routeApi = getRouteApi("/_app/division/");

export interface DivisionObjectivesProps {
  division: Division | undefined;
  divisionId: string;
  year: number;
  goals: DivisionGoals;
  canCreate: boolean;
  canManage: boolean;
  canEditMissions: boolean;
}

function useLeaveRemovedMission(
  missionId: string | undefined,
  found: boolean,
  settled: boolean,
  leave: () => void,
) {
  const shownId = useRef<string | undefined>(undefined);
  const leaveRef = useRef(leave);
  useEffect(() => {
    leaveRef.current = leave;
  });
  useEffect(() => {
    if (found) shownId.current = missionId;
    else if (settled && missionId && shownId.current === missionId) {
      shownId.current = undefined;
      leaveRef.current();
    }
  }, [missionId, found, settled]);
}

export function DivisionObjectives({
  division,
  divisionId,
  year,
  goals,
  canCreate,
  canManage,
  canEditMissions,
}: DivisionObjectivesProps) {
  const search = routeApi.useSearch();
  const late = search.risk === "late";
  const missionId = search.mission;
  const about = useOverlayParam("about");
  const editMission = useOverlayParam("editMission");
  const mayEditMissions = canEditMissions || division === undefined;
  const dialogInAddress =
    search.activity !== undefined ||
    search.about === "division" ||
    (mayEditMissions && (search.about !== undefined || search.editMission !== undefined)) ||
    (search.new !== undefined && (canCreate || division === undefined)) ||
    (search.edit !== undefined && (canManage || division === undefined));
  const added = useAddedKpi(goals.objectives);
  const navigate = useNavigate();
  const listLink = useGoalListLink({ divisionId, year, late });
  const group = goals.groups.find((g) => g.mission.id === missionId);
  const settled = !goals.query.isPending && !goals.query.error;
  useLeaveRemovedMission(
    missionId,
    group !== undefined,
    settled,
    () => void navigate({ ...listLink(), replace: true, resetScroll: false }),
  );
  const { openCreate, rowActions, dialogs } = useObjectiveDialogs({
    divisionId,
    year,
    missionId,
    canCreate,
    canManage,
  });
  return (
    <>
      <h2 className="sr-only">
        <Trans>
          Objectives <span className="font-numeric tabular-nums">{year}</span>
        </Trans>
      </h2>
      <GoalList
        division={division}
        divisionId={divisionId}
        year={year}
        late={late}
        goals={goals}
        selected={missionId ? { kind: "mission", id: missionId } : null}
        canEditMissions={canEditMissions}
        onAddMission={() => about.open("mission")}
        autoSelectFirst={!added.arriving && !dialogInAddress}
        readerEmpty={added.arriving ? <ReaderPending /> : undefined}
      >
        {missionId ? (
          <MissionReader
            group={group}
            divisionId={divisionId}
            goals={goals}
            year={year}
            late={late}
            addedKpiId={added.kpiId}
            onEdit={canEditMissions ? () => editMission.open(missionId) : undefined}
            onAddObjective={canCreate ? () => openCreate(missionId) : undefined}
            actions={rowActions}
          />
        ) : null}
      </GoalList>
      {dialogs}
    </>
  );
}

export function DivisionMap({
  division,
  divisionId,
  year,
  goals,
  canCreate,
  canManage,
  canEditMissions,
  zoomSlot,
}: DivisionObjectivesProps & { zoomSlot: HTMLElement | null }) {
  const { t } = useLingui();
  const about = useOverlayParam("about");
  const { openCreate, dialogs } = useObjectiveDialogs({
    divisionId,
    year,
    missionId: undefined,
    canCreate,
    canManage,
  });
  const { error } = goals.query;
  return (
    <section
      aria-label={t`Map`}
      className="flex min-h-0 min-w-0 flex-1 flex-col px-4 pt-3 pb-4 max-md:p-3 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
    >
      {error ? (
        <ErrorState
          error={error}
          title={t`Objectives couldn’t be loaded`}
          onRetry={goals.query.refetch}
        />
      ) : !division || !goals.objectives ? (
        <GoalMapFallback className="min-h-0 flex-1" />
      ) : (
        <DivisionGoalMapEntry
          division={division}
          year={year}
          objectives={goals.objectives}
          canAddMission={canEditMissions}
          canAddObjective={canCreate}
          onAddMission={() => about.open("mission")}
          onAddObjective={openCreate}
          zoomSlot={zoomSlot}
          className="min-h-0 flex-1"
        />
      )}
      {goals.paging ? (
        <LoadMoreButton {...goals.paging}>{t`Load more objectives`}</LoadMoreButton>
      ) : null}
      {dialogs}
    </section>
  );
}
