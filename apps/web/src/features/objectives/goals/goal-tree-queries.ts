import { useQueries, useQueryClient } from "@tanstack/react-query";

import {
  getGetGoalTreeQueryKey,
  getGetGoalTreeQueryOptions,
  useGetGoalTree,
} from "@/api/generated/endpoints/objectives/objectives";
import type { GoalTree } from "@/api/generated/model/goalTree";
import type { GoalTreeDivision } from "@/api/generated/model/goalTreeDivision";
import type { Objective } from "@/api/generated/model/objective";
import type { GoalSource } from "@/features/objectives/goals/goal-panel-context";
import { useDivisionObjectivesByMission } from "@/features/objectives/queries";
import { flattenPages } from "@/shared/data-table/load-more";

const OPENED_DIVISIONS_MAX = 20;

const isWhole = (division: GoalTreeDivision) => division.loaded && !division.truncated;

export function withMoreObjectives(
  division: GoalTreeDivision,
  more: readonly Objective[],
): GoalTreeDivision {
  const known = new Set(division.objectives.map((objective) => objective.id));
  const added = more.filter((objective) => !known.has(objective.id));
  if (added.length === 0) return division;
  return { ...division, objectives: [...division.objectives, ...added] };
}

function useMoreObjectives(division: GoalTreeDivision | undefined, year: number) {
  const rest = useDivisionObjectivesByMission({
    divisionId: division?.truncated ? division.id : undefined,
    year,
  });
  const loaded = rest.data ? flattenPages(rest.data) : [];
  const shown = division ? withMoreObjectives(division, loaded) : undefined;
  const missing =
    division?.truncated === true &&
    shown !== undefined &&
    shown.objectives.length < division.objective_count;
  const loadMore = async () => {
    const known = new Set(shown?.objectives.map((objective) => objective.id));
    let page = await rest.fetchNextPage();
    while (
      page.hasNextPage &&
      !page.isError &&
      flattenPages(page.data).every((objective) => known.has(objective.id))
    )
      page = await rest.fetchNextPage();
  };
  return {
    division: shown,
    paging: {
      hasNextPage: missing && rest.hasNextPage,
      isFetchingNextPage: rest.isFetchingNextPage,
      fetchNextPage: loadMore,
    },
  };
}

export function useGoalTree({
  divisionId,
  year,
  enabled = true,
}: {
  divisionId: string | null;
  year: number;
  enabled?: boolean;
}) {
  const queryClient = useQueryClient();
  const query = useGetGoalTree(
    { year, ...(divisionId ? { division_id: divisionId } : {}) },
    {
      query: {
        enabled,
        placeholderData: () => {
          if (!divisionId) return undefined;
          const all = queryClient.getQueryData<GoalTree>(getGetGoalTreeQueryKey({ year }));
          const division = all?.divisions.find((item) => item.id === divisionId);
          return all && division && isWhole(division)
            ? { ...all, truncated: false, divisions: [division] }
            : undefined;
        },
      },
    },
  );
  const { division, paging } = useMoreObjectives(
    divisionId ? query.data?.divisions[0] : undefined,
    year,
  );
  return {
    query,
    divisions: divisionId ? (division ? [division] : []) : (query.data?.divisions ?? []),
    paging,
  };
}

export function useMissionSource(
  divisionId: string | undefined,
  year: number,
  enabled: boolean,
): GoalSource {
  const { query, divisions } = useGoalTree({
    divisionId: divisionId ?? null,
    year,
    enabled: enabled && divisionId !== undefined,
  });
  return {
    divisions: divisionId === undefined ? [] : divisions,
    isPending: divisionId === undefined || query.isPending,
  };
}

export type OpenedDivision = {
  division: GoalTreeDivision | undefined;
  isPending: boolean;
  error: unknown;
  retry: () => void;
};

export function useOpenedDivisions(
  divisionIds: readonly string[],
  year: number,
): ReadonlyMap<string, OpenedDivision> {
  const ids = divisionIds.slice(0, OPENED_DIVISIONS_MAX);
  const reads = useQueries({
    queries: ids.map((id) => getGetGoalTreeQueryOptions({ year, division_id: id })),
  });
  return new Map(
    ids.map((id, index) => {
      const read = reads[index];
      return [
        id,
        {
          division: read?.data?.divisions[0],
          isPending: read?.isPending ?? true,
          error: read?.data ? null : (read?.error ?? null),
          retry: () => void read?.refetch(),
        },
      ];
    }),
  );
}
