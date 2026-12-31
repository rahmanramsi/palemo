import { keepPreviousData, type QueryClient } from "@tanstack/react-query";

import {
  getGetDashboardDivisionQueryOptions,
  getGetDashboardOverviewQueryOptions,
  getGetDashboardWorkloadQueryOptions,
  useGetDashboardDivision,
  useGetDashboardOverview,
  useGetDashboardWorkload,
} from "@/api/generated/endpoints/dashboard/dashboard";
import { isoWeekOf } from "@/features/dashboard/calendar";
import { todayInZone } from "@/shared/lib/org-date";
import { divisionMembersOptions } from "@/shared/lookups/division-members";

const STALE_MS_WITHIN_EXPENSIVE_RATE_LIMIT = 60_000;
const dashboardOptions = {
  staleTime: STALE_MS_WITHIN_EXPENSIVE_RATE_LIMIT,
  placeholderData: keepPreviousData,
} as const;

export function useDashboardOverview(year: number) {
  return useGetDashboardOverview({ year }, { query: dashboardOptions });
}

export function useDashboardDivision(divisionId: string, year: number, enabled = true) {
  return useGetDashboardDivision(divisionId, { year }, { query: { ...dashboardOptions, enabled } });
}

export function useDashboardWorkload(divisionId: string | undefined, week: string) {
  return useGetDashboardWorkload(
    { division_id: divisionId ?? "", week },
    { query: { ...dashboardOptions, enabled: divisionId !== undefined } },
  );
}

const thisYear = () => Number(todayInZone().slice(0, 4));

export function prefetchOverview(
  queryClient: QueryClient,
  search: { year?: number | undefined; division?: string | undefined },
) {
  const year = search.year ?? thisYear();
  if (search.division)
    void queryClient.prefetchQuery({
      ...getGetDashboardDivisionQueryOptions(search.division, { year }),
      staleTime: STALE_MS_WITHIN_EXPENSIVE_RATE_LIMIT,
    });
  else
    void queryClient.prefetchQuery({
      ...getGetDashboardOverviewQueryOptions({ year }),
      staleTime: STALE_MS_WITHIN_EXPENSIVE_RATE_LIMIT,
    });
}

export function prefetchWorkload(
  queryClient: QueryClient,
  search: { division_id: string; week?: string | undefined },
) {
  const week = search.week ?? isoWeekOf(todayInZone());
  void queryClient.prefetchQuery(divisionMembersOptions(search.division_id));
  void queryClient.prefetchQuery({
    ...getGetDashboardWorkloadQueryOptions({ division_id: search.division_id, week }),
    staleTime: STALE_MS_WITHIN_EXPENSIVE_RATE_LIMIT,
  });
}
