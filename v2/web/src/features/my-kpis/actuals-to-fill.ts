import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/api/client";
import type { ActualsToFillCount } from "@/api/generated/model/actualsToFillCount";
import { useActiveDivisionId } from "@/app/active-division";

const COUNT_STALE_MS = 60_000;
const COUNT_URL = "/api/v1/me/kpis/actuals-to-fill-count";
const REFRESHED_WITH_KPI_LISTS = "/api/v1/kpis";

export const actualsToFillQueryKey = (divisionId: string) =>
  [REFRESHED_WITH_KPI_LISTS, "actuals-to-fill-count", divisionId] as const;

export function useActualsToFill({ enabled = true }: { enabled?: boolean } = {}): {
  count: number;
} {
  const divisionId = useActiveDivisionId() ?? "";
  const query = useQuery({
    queryKey: actualsToFillQueryKey(divisionId),
    queryFn: ({ signal }) =>
      apiFetch<ActualsToFillCount>(
        `${COUNT_URL}?${new URLSearchParams({ division_id: divisionId })}`,
        { method: "GET", signal },
      ),
    staleTime: COUNT_STALE_MS,
    refetchOnWindowFocus: true,
    enabled: enabled && Boolean(divisionId),
  });
  return { count: query.data?.count ?? 0 };
}
