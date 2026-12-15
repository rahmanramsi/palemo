import { useInfiniteQuery } from "@tanstack/react-query";

import { getListMyTasksQueryKey, listMyTasks } from "@/api/generated/endpoints/me/me";
import { getListKpisQueryKey, listKpis } from "@/api/generated/endpoints/kpis/kpis";
import type { ListKpisParams } from "@/api/generated/model/listKpisParams";
import type { ListMyTasksParams } from "@/api/generated/model/listMyTasksParams";
import { nextCursorParam } from "@/shared/data-table/load-more";

export type DueFilter = "today" | "overdue" | "week" | "all" | "closed";

export const MY_TASKS_PAGE_SIZE = 25;
const SEPARATE_FROM_PLAIN_LIST_CACHE_SUFFIX = "infinite";

export function useMyTasks(due: DueFilter, q: string | undefined, enabled = true) {
  const params: ListMyTasksParams = {
    limit: MY_TASKS_PAGE_SIZE,
    ...(due === "all" ? {} : due === "closed" ? { state: "closed" } : { due }),
    ...(q ? { q } : {}),
  };
  return useInfiniteQuery({
    queryKey: [...getListMyTasksQueryKey(params), SEPARATE_FROM_PLAIN_LIST_CACHE_SUFFIX] as const,
    queryFn: ({ pageParam, signal }) =>
      listMyTasks({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled,
    placeholderData: (previous, previousQuery) => {
      const previousParams = previousQuery?.queryKey[1] as ListMyTasksParams | undefined;
      const keepCardsOnlyWithinSameDueTab =
        previousParams?.due === params.due && previousParams?.state === params.state;
      return keepCardsOnlyWithinSameDueTab ? previous : undefined;
    },
  });
}

export const MY_KPIS_PAGE_SIZE = 50;

export function useMyKpis(year: number) {
  const params: ListKpisParams = { pic_id: "me", year, limit: MY_KPIS_PAGE_SIZE };
  return useInfiniteQuery({
    queryKey: [...getListKpisQueryKey(params), SEPARATE_FROM_PLAIN_LIST_CACHE_SUFFIX] as const,
    queryFn: ({ pageParam, signal }) =>
      listKpis({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
  });
}
