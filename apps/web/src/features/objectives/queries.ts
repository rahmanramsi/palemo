import {
  keepPreviousData,
  useInfiniteQuery,
  usePrefetchQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type skipToken,
} from "@tanstack/react-query";

import {
  getGetKpiQueryKey,
  getKpi,
  getListObjectiveKpisQueryKey,
  getListKpisQueryKey,
  getListObjectiveKpisQueryOptions,
  useGetKpi,
  useListObjectiveKpis,
} from "@/api/generated/endpoints/kpis/kpis";
import {
  getGetObjectiveQueryKey,
  getGetObjectiveQueryOptions,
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
import type { Objective } from "@/api/generated/model/objective";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import type { RiskStatus } from "@/api/generated/model/riskStatus";
import { invalidateMissionSummaries } from "@/features/objectives/missions";
import { flattenPages, nextCursorParam } from "@/shared/data-table/load-more";
import type { ListPage } from "@/shared/data-table/types";
import { refreshScoresInBackground } from "@/shared/lib/score-cache";
import type { PageSize } from "@/shared/lib/search";

export const KPI_PAGE = 50;
export const KPI_LIMIT = 50;

export function useDivisionDetail(divisionId: string | undefined) {
  return useGetDivision(divisionId ?? "", { query: { enabled: Boolean(divisionId) } });
}

export const GROUPED_OBJECTIVES_PAGE = 100;

export function useDivisionObjectivesByMission(params: {
  divisionId: string | undefined;
  year: number;
  risk?: RiskStatus | undefined;
}) {
  const query = {
    division_id: params.divisionId ?? "",
    year: params.year,
    limit: GROUPED_OBJECTIVES_PAGE,
    ...(params.risk ? { risk: params.risk } : {}),
  };
  return useInfiniteQuery({
    queryKey: [...getListObjectivesQueryKey(query), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listObjectives({ ...query, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled: params.divisionId !== undefined,
  });
}

export function useListedObjective(objectiveId: string): Objective | undefined {
  const queryClient = useQueryClient();
  const lists = queryClient.getQueriesData<InfiniteData<ListPage<Objective>>>({
    queryKey: getListObjectivesQueryKey(),
    predicate: (query) => query.queryKey.at(-1) === "infinite",
  });
  for (const [, list] of lists) {
    const objective = flattenPages(list).find((item) => item.id === objectiveId);
    if (objective) return objective;
  }
  return undefined;
}

export function prefetchObjective(queryClient: QueryClient, objectiveId: string) {
  return Promise.all([
    queryClient.prefetchQuery(getGetObjectiveQueryOptions(objectiveId)),
    queryClient.prefetchQuery(getListObjectiveKpisQueryOptions(objectiveId, { limit: KPI_PAGE })),
  ]);
}

export function useObjective(objectiveId: string) {
  return useGetObjective(objectiveId);
}

export function useAddedObjective(objectiveId: string | undefined) {
  return useGetObjective(objectiveId ?? "", { query: { enabled: objectiveId !== undefined } });
}

export function useObjectiveKpis(objectiveId: string) {
  return useListObjectiveKpis(objectiveId, { limit: KPI_PAGE });
}

export function usePrefetchObjectiveKpis(objectiveId: string) {
  const { queryKey, queryFn } = getListObjectiveKpisQueryOptions(objectiveId, { limit: KPI_PAGE });
  usePrefetchQuery({ queryKey, queryFn: queryFn as Exclude<typeof queryFn, typeof skipToken> });
}

export function useKpi(kpiId: string) {
  return useGetKpi(kpiId);
}

export const KPI_TASKS_PAGE_SIZE = 10;

export function useKpiTasks(divisionId: string, kpiId: string, enabled: boolean) {
  const params = { division_id: divisionId, kpi_id: kpiId, limit: KPI_TASKS_PAGE_SIZE };
  return useInfiniteQuery({
    queryKey: [...getListTasksQueryKey(params), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listTasks({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled: enabled && Boolean(divisionId),
  });
}

export function invalidateObjectiveLists(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: getListObjectivesQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListKpisQueryKey() }),
    invalidateMissionSummaries(queryClient),
  ]);
}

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
  refreshScoresInBackground(queryClient);
  return invalidateObjectiveLists(queryClient);
}

export function invalidateObjectiveTree(queryClient: QueryClient, objectiveId: string) {
  refreshScoresInBackground(queryClient);
  return invalidateObjectiveTreeWithoutScores(queryClient, objectiveId);
}

export function invalidateObjectiveTreeWithoutScores(
  queryClient: QueryClient,
  objectiveId: string,
) {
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
  queryClient.removeQueries({
    queryKey: getGetObjectiveQueryKey(objectiveId),
    exact: true,
    type: "inactive",
  });
  queryClient.removeQueries({
    queryKey: getListObjectiveKpisQueryKey(objectiveId),
    type: "inactive",
  });
  refreshScoresInBackground(queryClient);
  return invalidateObjectiveLists(queryClient);
}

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
