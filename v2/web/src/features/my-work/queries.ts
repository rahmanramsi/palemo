import { useInfiniteQuery } from "@tanstack/react-query";

import { getListMyTasksQueryKey, listMyTasks } from "@/api/generated/endpoints/me/me";
import { getListKpisQueryKey, listKpis } from "@/api/generated/endpoints/kpis/kpis";
import type { ListKpisParams } from "@/api/generated/model/listKpisParams";
import type { ListMyTasksParams } from "@/api/generated/model/listMyTasksParams";
import { nextCursorParam } from "@/shared/data-table/load-more";

export type DueFilter = "today" | "overdue" | "week" | "all";

/** Cards per request ("Load more" adds the next page). */
export const MY_TASKS_PAGE_SIZE = 25;

/**
 * GET /me/tasks as "Load more" pages (K-UX15; UX §7.1 shows cards at every size). The cursor is
 * not in the URL, so a refresh starts at the first page; the `due` tab is in the URL. Pages are
 * appended in server order (due date nulls last, urgent first, id); `due` is evaluated by the
 * server in Asia/Jakarta.
 */
export function useMyTasks(due: DueFilter, q: string | undefined) {
  const params: ListMyTasksParams = {
    limit: MY_TASKS_PAGE_SIZE,
    ...(due === "all" ? {} : { due }),
    ...(q ? { q } : {}),
  };
  return useInfiniteQuery({
    // Own suffix: infinite data must not share a cache entry with a plain list query.
    queryKey: [...getListMyTasksQueryKey(params), "infinite"] as const,
    queryFn: ({ pageParam, signal }) =>
      listMyTasks({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    // Keep the previous cards only while the search text changes within the same tab (no skeleton
    // flash per keystroke). No keepPreviousData across tabs: on a tab change the old tab's cards would stay, then be reordered when
    // the new tab arrives (shared task ids reuse their DOM nodes), a late shift of ~0.5 CLS at
    // 390 px. The fixed-height skeleton appears within the click instead (UX §12.2, cards do not jump).
    placeholderData: (previous, previousQuery) => {
      const prev = previousQuery?.queryKey[1] as ListMyTasksParams | undefined;
      return prev?.due === params.due ? previous : undefined;
    },
  });
}

/** "My KPIs" page size (GET /kpis?pic_id=me&year=…; "Load more" adds the next cursor page). */
export const MY_KPIS_PAGE_SIZE = 50;

/**
 * My work › "My KPIs" (PLAN §4, F4): every KPI the caller is PIC of in `year` (the current year in
 * the organization time zone), as cursor pages in the API's order. The key starts with
 * getListKpisQueryKey(params), so invalidateAfterCheckin() (prefix `/api/v1/kpis`) refreshes it.
 */
export function useMyKpis(year: number) {
  const params: ListKpisParams = { pic_id: "me", year, limit: MY_KPIS_PAGE_SIZE };
  return useInfiniteQuery({
    queryKey: [...getListKpisQueryKey(params), "infinite"] as const,
    queryFn: ({ pageParam, signal }) =>
      listKpis({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
  });
}
