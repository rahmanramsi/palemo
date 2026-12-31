import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";

import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import { GoalList, LateFilter } from "@/features/objectives/components/goal-list";
import { ObjectiveReader } from "@/features/objectives/components/objective-reader";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { useDivisionArea } from "@/features/objectives/division-area";
import {
  useDivisionDetail,
  useListedObjective,
  useObjective,
  usePrefetchObjectiveKpis,
} from "@/features/objectives/queries";
import { useDivisionGoals } from "@/features/objectives/use-division-goals";
import { currentYear } from "@/features/objectives/year";
import { isRecordId } from "@/shared/detail/detail-nav";
import { DetailFallback } from "@/shared/detail/detail-states";
import { ReaderPending } from "@/shared/list-reader/reader-parts";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { useOverlayParam } from "@/shared/overlays/use-overlay-param";

const routeApi = getRouteApi("/_app/objectives/$objectiveId/");

export function ObjectivePage() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  const areaName = i18n._(area.label);
  const { objectiveId } = routeApi.useParams();
  const late = routeApi.useSearch({ select: (s) => s.risk === "late" });
  const access = useObjectiveAccess();
  const phone = useIsMobile();
  const about = useOverlayParam("about");
  const query = useObjective(objectiveId);
  const listed = useListedObjective(objectiveId);
  usePrefetchObjectiveKpis(objectiveId);

  const [lastDetail, setLastDetail] = useState(query.data);
  if (query.data && query.data !== lastDetail) setLastDetail(query.data);
  const detail = query.data ?? (lastDetail?.id === objectiveId ? lastDetail : undefined);
  const known = detail ?? listed;
  const divisionId = known?.division_id;
  const year = known?.year ?? currentYear();
  const division = useDivisionDetail(divisionId).data;
  const goals = useDivisionGoals({ divisionId, year, late, selected: known });

  if (!known && (query.error || !isRecordId(objectiveId)))
    return (
      <DetailFallback
        query={query}
        validId={isRecordId(objectiveId)}
        objectName={t`Objective`}
        errorTitle={t`Objective couldn’t be loaded`}
        unavailable={{
          title: t`Objective not available`,
          list: { label: t`Go to ${areaName}`, link: { to: area.to } },
        }}
      />
    );

  const topics =
    year < currentYear() || known?.risk_status === "late"
      ? (["achievement", "late"] as const)
      : (["achievement"] as const);
  return (
    <DivisionFrame
      division={division}
      divisionId={divisionId}
      divisionName={detail?.division_name}
      section="objectives"
      year={known ? year : undefined}
      yearOpensList
      documentTitle={known ? `${known.name} – ${t`Objectives`}` : undefined}
      activityValue="division"
      body="fill"
      tools={
        phone ? (
          <LateFilter
            divisionId={divisionId}
            year={year}
            late={late}
            disabled={goals.objectiveCount === 0 && !late}
          />
        ) : null
      }
      help={<ReadingGuide topics={topics} />}
    >
      <GoalList
        division={division}
        divisionId={divisionId}
        year={year}
        late={late}
        goals={goals}
        selected={{ kind: "objective", id: objectiveId }}
        canEditMissions={access.canEditStatement(division)}
        onAddMission={() => about.open("mission")}
      >
        {known ? (
          <ObjectiveReader
            detail={detail}
            listed={listed}
            error={query.error}
            late={late}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <ReaderPending />
        )}
      </GoalList>
    </DivisionFrame>
  );
}
