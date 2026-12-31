import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import type { Objective } from "@/api/generated/model/objective";
import { addedToListFrom } from "@/features/objectives/list-return";
import { useAddedObjective } from "@/features/objectives/queries";

export function useAddedKpi(objectives: readonly Objective[] | undefined) {
  const navigate = useNavigate();
  const incoming = useRouterState({ select: (s) => s.location.state.divisionListAdded });
  const [kpiId, setKpiId] = useState<string | null>(null);
  const added = incoming === undefined ? null : addedToListFrom({ divisionListAdded: incoming });
  if (added && added.kpiId !== kpiId) setKpiId(added.kpiId);

  const listed = objectives?.find((o) => o.id === added?.objectiveId);
  const fetched = useAddedObjective(added && objectives && !listed ? added.objectiveId : undefined);
  const found = listed ?? fetched.data;
  const missionId = found?.mission.id;
  const divisionId = found?.division_id;
  const settled =
    incoming !== undefined && (added === null || missionId !== undefined || fetched.isError);

  useEffect(() => {
    if (!settled) return;
    void navigate({
      to: ".",
      search: ((prev: Record<string, unknown>) =>
        missionId ? { ...prev, mission: missionId, division: divisionId } : prev) as never,
      state: (prev) => ({ ...prev, divisionListAdded: undefined }),
      replace: true,
      resetScroll: false,
    });
  }, [settled, missionId, divisionId, navigate]);

  return { kpiId, arriving: incoming !== undefined };
}
