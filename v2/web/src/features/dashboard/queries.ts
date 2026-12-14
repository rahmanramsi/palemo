// Dashboard reads (W6). One aggregate request per screen; the API computes every number. Rate limit
// class `expensive` (30/min per user), so results stay fresh for a minute and previous data stays
// on screen (dimmed) while a new year/week/filter loads.
//
// Prefetch: route loaders would add ~0.1–0.15 kB gzip to the entry (measured: loaderDeps/loader
// stubs stay in the main chunk even with `codeSplitGroupings`), over the bundle budget. Instead,
// links inside the dashboard start the next screen's request on hover/focus (`prefetch*`, lazy
// chunk only); a direct visit starts it when the page mounts. Keys match the hooks' params.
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

const STALE_MS = 60_000;
const queryOptions = { staleTime: STALE_MS, placeholderData: keepPreviousData } as const;

export function useDashboardOverview(year: number) {
  return useGetDashboardOverview({ year }, { query: queryOptions });
}

export function useDashboardDivision(divisionId: string, year: number) {
  return useGetDashboardDivision(divisionId, { year }, { query: queryOptions });
}

/** `divisionId` undefined while the default division is still unknown (no request yet). */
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

/** Query params from the URL search; absent filters are omitted (API defaults apply). */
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

// ---- Link prefetch (hover/focus; never awaited, errors surface in the page) ----

const thisYear = () => Number(todayInZone().slice(0, 4));

export function prefetchOverview(
  queryClient: QueryClient,
  search: { year?: number | undefined; division?: string | undefined },
) {
  const year = search.year ?? thisYear();
  if (search.division)
    void queryClient.prefetchQuery({
      ...getGetDashboardDivisionQueryOptions(search.division, { year }),
      staleTime: STALE_MS,
    });
  else
    void queryClient.prefetchQuery({
      ...getGetDashboardOverviewQueryOptions({ year }),
      staleTime: STALE_MS,
    });
}

export function prefetchWorkload(
  queryClient: QueryClient,
  search: { division_id: string; week?: string | undefined },
) {
  const week = search.week ?? isoWeekOf(todayInZone());
  void queryClient.prefetchQuery({
    ...getGetDashboardWorkloadQueryOptions({ division_id: search.division_id, week }),
    staleTime: STALE_MS,
  });
}
