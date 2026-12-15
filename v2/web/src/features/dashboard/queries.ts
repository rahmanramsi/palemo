import { keepPreviousData, type QueryClient } from "@tanstack/react-query";

import {
  getGetDashboardDivisionQueryOptions,
  getGetDashboardDurationsQueryOptions,
  getGetDashboardOverviewQueryOptions,
  getGetDashboardWorkloadQueryOptions,
  useGetDashboardDivision,
  useGetDashboardDurations,
  useGetDashboardOverview,
  useGetDashboardWorkload,
} from "@/api/generated/endpoints/dashboard/dashboard";
import type { GetDashboardDurationsParams } from "@/api/generated/model/getDashboardDurationsParams";
import { isoWeekOf } from "@/features/dashboard/calendar";
import { todayInZone } from "@/shared/lib/org-date";

const STALE_MS_WITHIN_EXPENSIVE_RATE_LIMIT = 60_000;
const queryOptions = {
  staleTime: STALE_MS_WITHIN_EXPENSIVE_RATE_LIMIT,
  placeholderData: keepPreviousData,
} as const;

export function useDashboardOverview(year: number) {
  return useGetDashboardOverview({ year }, { query: queryOptions });
}

export function useDashboardDivision(divisionId: string, year: number, enabled = true) {
  return useGetDashboardDivision(divisionId, { year }, { query: { ...queryOptions, enabled } });
}

export function useDashboardWorkload(divisionId: string | undefined, week: string) {
  return useGetDashboardWorkload(
    { division_id: divisionId ?? "", week },
    { query: { ...queryOptions, enabled: divisionId !== undefined } },
  );
}

type DurationsSearch = {
  project_type?: string | undefined;
  division_id?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
};

export function durationsParams(search: DurationsSearch): GetDashboardDurationsParams {
  return {
    ...(search.project_type ? { project_type: search.project_type } : {}),
    ...(search.division_id ? { division_id: search.division_id } : {}),
    ...(search.from ? { from: search.from } : {}),
    ...(search.to ? { to: search.to } : {}),
  };
}

export function useDashboardDurations(search: DurationsSearch, enabled: boolean) {
  return useGetDashboardDurations(durationsParams(search), {
    query: { ...queryOptions, enabled },
  });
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
  void queryClient.prefetchQuery({
    ...getGetDashboardWorkloadQueryOptions({ division_id: search.division_id, week }),
    staleTime: STALE_MS_WITHIN_EXPENSIVE_RATE_LIMIT,
  });
}
