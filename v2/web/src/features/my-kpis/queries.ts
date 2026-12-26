import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";

import { useActiveDivisionId } from "@/app/active-division";
import { getListKpisQueryKey, listKpis } from "@/api/generated/endpoints/kpis/kpis";
import type { ListKpisParams } from "@/api/generated/model/listKpisParams";
import { nextCursorParam } from "@/shared/data-table/load-more";

export const DUE_KPIS_PAGE_SIZE = 100;
export const OTHER_KPIS_PAGE_SIZE = 50;
const SEPARATE_FROM_PLAIN_LIST_CACHE_SUFFIX = "infinite";

function useMyKpis(year: number | undefined, needsCheckin: boolean, limit: number) {
  const divisionId = useActiveDivisionId() ?? "";
  const params: ListKpisParams = {
    division_id: divisionId,
    pic_id: "me",
    ...(year === undefined ? {} : { year }),
    needs_checkin: needsCheckin,
    limit,
  };
  return useInfiniteQuery({
    queryKey: [...getListKpisQueryKey(params), SEPARATE_FROM_PLAIN_LIST_CACHE_SUFFIX] as const,
    queryFn: ({ pageParam, signal }) =>
      listKpis({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    placeholderData: keepPreviousData,
    enabled: Boolean(divisionId),
  });
}

export function useDueKpis(year?: number) {
  return useMyKpis(year, true, DUE_KPIS_PAGE_SIZE);
}

export function useOtherKpis(year: number) {
  return useMyKpis(year, false, OTHER_KPIS_PAGE_SIZE);
}
