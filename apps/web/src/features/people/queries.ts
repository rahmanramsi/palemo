import { useInfiniteQuery } from "@tanstack/react-query";

import { getListKpisQueryKey, listKpis } from "@/api/generated/endpoints/kpis/kpis";
import { getListTasksQueryKey, listTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { ListKpisParams } from "@/api/generated/model/listKpisParams";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import { nextCursorParam } from "@/shared/data-table/load-more";

export const PERSON_TASKS_PAGE_SIZE = 50;
const KPIS_PAGE_SIZE = 25;
const SEPARATE_FROM_PLAIN_LIST_CACHE_SUFFIX = "infinite";

export function usePersonTasks(divisionId: string, personId: string) {
  const params: ListTasksParams = {
    division_id: divisionId,
    assignee_id: personId,
    open: true,
    limit: PERSON_TASKS_PAGE_SIZE,
  };
  return useInfiniteQuery({
    queryKey: [...getListTasksQueryKey(params), SEPARATE_FROM_PLAIN_LIST_CACHE_SUFFIX] as const,
    queryFn: ({ pageParam, signal }) =>
      listTasks({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
  });
}

export function usePersonKpis(divisionId: string, personId: string, year: number) {
  const params: ListKpisParams = {
    division_id: divisionId,
    pic_id: personId,
    year,
    limit: KPIS_PAGE_SIZE,
  };
  return useInfiniteQuery({
    queryKey: [...getListKpisQueryKey(params), SEPARATE_FROM_PLAIN_LIST_CACHE_SUFFIX] as const,
    queryFn: ({ pageParam, signal }) =>
      listKpis({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
  });
}
