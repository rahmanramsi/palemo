import { useInfiniteQuery } from "@tanstack/react-query";

import { getListTasksQueryKey, listTasks } from "@/api/generated/endpoints/tasks/tasks";
import {
  BOARD_KEPT_MS,
  BOARD_SUFFIX,
  laneParams,
  type BoardLane,
  type BoardScope,
} from "@/features/tasks/board/board-model";
import { firstLanePage } from "@/features/tasks/board/lane-pages";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { nextCursorParam } from "@/shared/data-table/load-more";

export function laneKey(scope: BoardScope, lane: BoardLane, filters: TaskFilters) {
  return [...getListTasksQueryKey(laneParams(scope, lane, filters)), BOARD_SUFFIX] as const;
}

export function useLane(scope: BoardScope, lane: BoardLane, filters: TaskFilters, enabled = true) {
  const params = laneParams(scope, lane, filters);
  return useInfiniteQuery({
    queryKey: laneKey(scope, lane, filters),
    queryFn: ({ pageParam, signal }) =>
      pageParam
        ? listTasks({ ...params, cursor: pageParam }, { signal })
        : firstLanePage(scope, lane, filters, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled: enabled && Boolean(scope.division_id),
    gcTime: BOARD_KEPT_MS,
  });
}
