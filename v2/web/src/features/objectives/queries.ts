import {
  keepPreviousData,
  useInfiniteQuery,
  usePrefetchQuery,
  type QueryClient,
  type skipToken,
} from "@tanstack/react-query";

import {
  getGetKpiQueryKey,
  getKpi,
  getListObjectiveKpisQueryKey,
  getListObjectiveKpisQueryOptions,
  useGetKpi,
  useListObjectiveKpis,
} from "@/api/generated/endpoints/kpis/kpis";
import {
  getGetObjectiveQueryKey,
  getListObjectivesQueryKey,
  getObjective,
  listObjectives,
  useGetObjective,
  useListObjectives,
} from "@/api/generated/endpoints/objectives/objectives";
import {
  getDivision,
  getGetDivisionQueryKey,
  useGetDivision,
} from "@/api/generated/endpoints/organization/organization";
import { getListTasksQueryKey, listTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { Kpi } from "@/api/generated/model/kpi";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import type { RiskStatus } from "@/api/generated/model/riskStatus";
import { invalidateMissionSummaries } from "@/features/objectives/missions";
import { nextCursorParam } from "@/shared/data-table/load-more";
import type { PageSize } from "@/shared/lib/search";

/** Contract: an objective holds at most 50 KPIs, so one page of 50 is always the full set. */
export const KPI_PAGE = 50;

export function useDivisionDetail(divisionId: string | undefined) {
  return useGetDivision(divisionId ?? "", { query: { enabled: Boolean(divisionId) } });
}

export function useObjectivesList(params: {
  divisionId?: string | undefined;
  year: number;
  risk?: RiskStatus | undefined;
  cursor?: string | undefined;
  limit: PageSize;
  enabled?: boolean;
}) {
  return useListObjectives(
    {
      year: params.year,
      limit: params.limit,
      ...(params.divisionId ? { division_id: params.divisionId } : {}),
      ...(params.risk ? { risk: params.risk } : {}),
      ...(params.cursor ? { cursor: params.cursor } : {}),
    },
    { query: { enabled: params.enabled ?? true, placeholderData: keepPreviousData } },
  );
}

/** Page size of the division's objectives grouped by mission (contract maximum). */
export const GROUPED_OBJECTIVES_PAGE = 100;

/**
 * Objectives of one division and year for the list grouped by mission: pages of 100 ("Load more
 * objectives"), so the groups are built from whole pages instead of one request per mission.
 */
export function useDivisionObjectivesByMission(params: {
  divisionId: string;
  year: number;
  risk?: RiskStatus | undefined;
  missionId?: string | undefined;
}) {
  const query = {
    division_id: params.divisionId,
    year: params.year,
    limit: GROUPED_OBJECTIVES_PAGE,
    ...(params.risk ? { risk: params.risk } : {}),
    ...(params.missionId ? { mission_id: params.missionId } : {}),
  };
  return useInfiniteQuery({
    queryKey: [...getListObjectivesQueryKey(query), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listObjectives({ ...query, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
  });
}

export function useObjective(objectiveId: string) {
  return useGetObjective(objectiveId);
}

/** Full KPI records (with PIC name, task counts, version) of one objective: one request. */
export function useObjectiveKpis(objectiveId: string) {
  return useListObjectiveKpis(objectiveId, { limit: KPI_PAGE });
}

/**
 * Start the KPI request from the route param while GET /objectives/{id} is still loading (no
 * waterfall). Same query key as useObjectiveKpis, so KpiSection reuses it. No subscription here.
 */
export function usePrefetchObjectiveKpis(objectiveId: string) {
  const { queryKey, queryFn } = getListObjectiveKpisQueryOptions(objectiveId, { limit: KPI_PAGE });
  // The generated options type allows `skipToken`; these options never use it.
  usePrefetchQuery({ queryKey, queryFn: queryFn as Exclude<typeof queryFn, typeof skipToken> });
}

export function useKpi(kpiId: string) {
  return useGetKpi(kpiId);
}

/** Tasks under one KPI (Q9), position order; requested only when the panel is open. */
export function useKpiTasks(kpiId: string, enabled: boolean) {
  const params = { kpi_id: kpiId, limit: 10 };
  return useInfiniteQuery({
    queryKey: [...getListTasksQueryKey(params), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listTasks({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled,
  });
}

// ---------------------------------------------------------------------------------------------
// Cache helpers used by mutations.

/** Objective lists (division page, overview) show achievement and risk derived from KPIs. */
export function invalidateObjectiveLists(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: getListObjectivesQueryKey() }),
    // Objective count, achievement and risk per mission follow objective and KPI changes.
    invalidateMissionSummaries(queryClient),
  ]);
}

/**
 * After the division's mission list changed: lists, details (`Objective.mission` carries the
 * mission's number and text) and mission summaries.
 */
export function invalidateMissionDependents(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({
      predicate: (query) => {
        const key = query.queryKey[0];
        return typeof key === "string" && key.startsWith("/api/v1/objectives");
      },
    }),
    invalidateMissionSummaries(queryClient),
  ]);
}

export function storeObjective(queryClient: QueryClient, objective: ObjectiveDetail) {
  queryClient.setQueryData(getGetObjectiveQueryKey(objective.id), objective);
  return invalidateObjectiveLists(queryClient);
}

/** After a KPI change: the objective (version, weights, achievement), its KPI list and lists. */
export function invalidateObjectiveTree(queryClient: QueryClient, objectiveId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetObjectiveQueryKey(objectiveId) }),
    queryClient.invalidateQueries({ queryKey: getListObjectiveKpisQueryKey(objectiveId) }),
    invalidateObjectiveLists(queryClient),
  ]);
}

export function storeKpi(queryClient: QueryClient, kpi: Kpi) {
  queryClient.setQueryData(getGetKpiQueryKey(kpi.id), kpi);
  return invalidateObjectiveTree(queryClient, kpi.objective_id);
}

export function removeObjective(queryClient: QueryClient, objectiveId: string) {
  queryClient.removeQueries({ queryKey: getGetObjectiveQueryKey(objectiveId), exact: true });
  queryClient.removeQueries({ queryKey: getListObjectiveKpisQueryKey(objectiveId) });
  return invalidateObjectiveLists(queryClient);
}

/** Refetch after 412: the latest record carries the new version for If-Match. */
export function fetchLatestObjective(queryClient: QueryClient, objectiveId: string) {
  return queryClient.fetchQuery({
    queryKey: getGetObjectiveQueryKey(objectiveId),
    queryFn: ({ signal }) => getObjective(objectiveId, { signal }),
    staleTime: 0,
  });
}

export function fetchLatestKpi(queryClient: QueryClient, kpiId: string) {
  return queryClient.fetchQuery({
    queryKey: getGetKpiQueryKey(kpiId),
    queryFn: ({ signal }) => getKpi(kpiId, { signal }),
    staleTime: 0,
  });
}

export function fetchLatestDivision(queryClient: QueryClient, divisionId: string) {
  return queryClient.fetchQuery({
    queryKey: getGetDivisionQueryKey(divisionId),
    queryFn: ({ signal }) => getDivision(divisionId, { signal }),
    staleTime: 0,
  });
}
