import type { Objective } from "@/api/generated/model/objective";
import { missionGroups, withAddedObjective, yearCounts } from "@/features/objectives/mission-list";
import { useMissionSummary } from "@/features/objectives/missions";
import { useDivisionObjectivesByMission } from "@/features/objectives/queries";
import { flattenPages } from "@/shared/data-table/load-more";

export function useDivisionGoals({
  divisionId,
  year,
  late,
  selected,
}: {
  divisionId: string | undefined;
  year: number;
  late: boolean;
  selected: Objective | undefined;
}) {
  const summary = useMissionSummary(divisionId, year);
  const objectives = useDivisionObjectivesByMission({
    divisionId,
    year,
    risk: late ? "late" : undefined,
  });
  const loaded = objectives.data ? flattenPages(objectives.data) : undefined;
  const belongsHere =
    selected?.division_id === divisionId &&
    selected?.year === year &&
    (!late || selected.risk_status === "late");
  const groups =
    loaded && summary.data
      ? missionGroups(
          summary.data.items,
          withAddedObjective(loaded, belongsHere ? selected : undefined),
        )
      : [];
  const ready = loaded !== undefined && summary.data !== undefined;
  const error = ready ? null : (objectives.error ?? summary.error);
  return {
    groups,
    objectives: loaded,
    objectiveCount: summary.data ? yearCounts(summary.data.items).objectives : undefined,
    query: {
      isPending: !ready && !error,
      error,
      refetch: () => {
        if (objectives.isError) void objectives.refetch();
        if (summary.isError) void summary.refetch();
      },
    },
    paging: objectives.hasNextPage
      ? {
          hasNextPage: true,
          isFetchingNextPage: objectives.isFetchingNextPage,
          isFetchNextPageError: objectives.isFetchNextPageError,
          fetchNextPage: objectives.fetchNextPage,
        }
      : undefined,
  };
}

export type DivisionGoals = ReturnType<typeof useDivisionGoals>;
