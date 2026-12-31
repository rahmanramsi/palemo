import { useLingui } from "@lingui/react/macro";

import { DivisionRecord } from "@/features/dashboard/panel/division-record";
import { KpiContent } from "@/features/dashboard/panel/kpi-record";
import { PanelPending } from "@/features/dashboard/panel/panel-parts";
import { DivisionAbout } from "@/features/objectives/components/division-about";
import { GoalScore } from "@/features/objectives/components/goal-score";
import { useGoalSource } from "@/features/objectives/goals/goal-panel-context";
import type { GoalRef } from "@/features/objectives/goals/goal-ref";
import { MissionRecord } from "@/features/objectives/goals/mission-record";
import { ObjectiveRecord } from "@/features/objectives/goals/objective-record";
import { useKpiSheetPanels } from "@/features/objectives/kpi-panels";
import { useDivisionDetail } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { PersonContent } from "@/features/people/components/person-sheet";
import { ReaderBody, ReaderTitle } from "@/shared/list-reader/reader-parts";
import { useCheckinOverlay } from "@/features/objectives/checkins";

function KpiPanel({ kpiId, onGone }: { kpiId: string; onGone: () => void }) {
  const panels = useKpiSheetPanels();
  const checkin = useCheckinOverlay();
  return (
    <KpiContent
      kpiId={kpiId}
      onGone={onGone}
      panels={{
        ...panels,
        actual: {
          mode: undefined,
          period: undefined,
          open: (mode, period) =>
            checkin.open({ kpi: kpiId, checkin: mode, ...(period ? { period } : {}) }),
          close: checkin.close,
        },
      }}
    />
  );
}

function VisionRecord({ divisionId, year }: { divisionId: string; year: number }) {
  const { t } = useLingui();
  const division = useDivisionDetail(divisionId).data;
  const source = useGoalSource()?.divisions.find((item) => item.id === divisionId);
  if (!division) return <PanelPending />;
  return (
    <ReaderBody className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid min-w-0 gap-1">
        <p className="text-sm text-muted-foreground tabular-nums">
          {t`Division`} · {year}
        </p>
        <ReaderTitle dir="auto">{division.name}</ReaderTitle>
        <GoalScore value={source?.achievement ?? null} />
      </header>
      <DivisionAbout division={division} onAddVision={undefined} onChooseSupervisor={undefined} />
    </ReaderBody>
  );
}

function DivisionPanel({ divisionId, year }: { divisionId: string; year: number | undefined }) {
  const source = useGoalSource();
  const division = source?.divisions.find((item) => item.id === divisionId);
  if (!division && source?.isPending) return <PanelPending />;
  return division?.permissions.can_view_dashboard === true ? (
    <DivisionRecord divisionId={divisionId} year={year} />
  ) : (
    <VisionRecord divisionId={divisionId} year={year ?? currentYear()} />
  );
}

export default function GoalRecord({
  target,
  year,
  onGone,
}: {
  target: GoalRef;
  year: number | undefined;
  onGone: () => void;
}) {
  switch (target.kind) {
    case "kpi":
      return <KpiPanel kpiId={target.id} onGone={onGone} />;
    case "objective":
      return <ObjectiveRecord objectiveId={target.id} />;
    case "mission":
      return <MissionRecord missionId={target.id} year={year} />;
    case "division":
      return <DivisionPanel divisionId={target.id} year={year} />;
    case "person":
      return <PersonContent target={target} />;
  }
}
