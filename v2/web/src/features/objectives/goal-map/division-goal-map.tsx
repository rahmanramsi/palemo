import { useLingui } from "@lingui/react/macro";
import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import type { Division } from "@/api/generated/model/division";
import type { Objective } from "@/api/generated/model/objective";
import GoalMap from "@/features/objectives/goal-map/goal-map";
import { addedKpiFrom } from "@/features/objectives/goal-map/kpi-return";
import { GoalMapFallback } from "@/features/objectives/goal-map/lazy";
import { useMissionSummary } from "@/features/objectives/missions";
import { canAddKpiFromMap } from "@/features/objectives/goal-map/permissions";
import { ErrorState } from "@/shared/async/error-state";

export type DivisionGoalMapProps = {
  division: Division;
  year: number;
  objectives: readonly Objective[];
  canAddMission: boolean;
  canAddObjective: boolean;
  onAddMission: () => void;
  onAddObjective: (missionId: string) => void;
  className?: string | undefined;
};

export default function DivisionGoalMap({
  division,
  year,
  objectives,
  canAddMission,
  canAddObjective,
  onAddMission,
  onAddObjective,
  className,
}: DivisionGoalMapProps) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const router = useRouter();
  const addingMission = useSearch({
    strict: false,
    select: (search) => search.about === "mission",
  });
  const [addedKpi] = useState(() => addedKpiFrom(router.state.location.state));
  useEffect(() => {
    if (!addedKpi) return;
    void navigate({
      to: ".",
      search: true,
      state: (prev) => ({ ...prev, goalMapAddedKpi: undefined }),
      replace: true,
      resetScroll: false,
    });
  }, [addedKpi, navigate]);
  const summary = useMissionSummary(division.id, year);

  if (summary.isError && !summary.data) {
    return (
      <ErrorState
        error={summary.error}
        title={t`Objectives couldn’t be loaded`}
        onRetry={() => void summary.refetch()}
      />
    );
  }
  if (!summary.data) return <GoalMapFallback className={className} />;

  return (
    <GoalMap
      division={division}
      objectives={objectives}
      missionSummary={summary.data.items}
      addedKpi={addedKpi}
      addingMission={addingMission}
      canAddMission={canAddMission}
      canAddObjective={canAddObjective}
      canAddKpi={canAddKpiFromMap}
      onAddMission={() => onAddMission()}
      onAddObjective={onAddObjective}
      onAddKpi={(objectiveId) =>
        void navigate({
          to: "/objectives/$objectiveId/kpis/new",
          params: { objectiveId },
          state: { goalMapYear: year },
        })
      }
      onObjectiveClick={(objectiveId) =>
        void navigate({ to: "/objectives/$objectiveId", params: { objectiveId } })
      }
      className={className}
    />
  );
}
