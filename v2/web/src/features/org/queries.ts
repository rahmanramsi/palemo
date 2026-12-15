import {
  keepPreviousData,
  usePrefetchQuery,
  type QueryClient,
  type skipToken,
} from "@tanstack/react-query";

import {
  getDivision,
  getGetDivisionQueryKey,
  getGetTeamQueryKey,
  getGetTenantQueryKey,
  getListDivisionsQueryKey,
  getListTeamsQueryKey,
  getListTeamsQueryOptions,
  getTeam,
  useGetDivision,
  useGetTenant,
  useGetTeam,
  useListDivisions,
  useListTeams,
} from "@/api/generated/endpoints/organization/organization";
import {
  getGetDashboardDivisionQueryKey,
  getGetDashboardDurationsQueryKey,
  getGetDashboardOverviewQueryKey,
  getGetDashboardWorkloadQueryKey,
} from "@/api/generated/endpoints/dashboard/dashboard";
import {
  getListKnowledgeQueryKey,
  getListShareTargetsQueryKey,
} from "@/api/generated/endpoints/knowledge/knowledge";
import { getListKpisQueryKey } from "@/api/generated/endpoints/kpis/kpis";
import { getListMyReviewsQueryKey, getListMyTasksQueryKey } from "@/api/generated/endpoints/me/me";
import { getListObjectivesQueryKey } from "@/api/generated/endpoints/objectives/objectives";
import { getListProjectsQueryKey } from "@/api/generated/endpoints/projects/projects";
import { getListTasksQueryKey } from "@/api/generated/endpoints/tasks/tasks";
import { getListPeopleQueryKey, getListUsersQueryKey } from "@/api/generated/endpoints/users/users";
import type { Division } from "@/api/generated/model/division";
import { meQueryOptions } from "@/app/session";
import type { Tenant } from "@/api/generated/model/tenant";
import type { TeamDetail } from "@/api/generated/model/teamDetail";
import type { PageSize } from "@/shared/lib/search";

export function useDivisionsList(
  search: {
    cursor?: string | undefined;
    limit: PageSize;
    q?: string | undefined;
    archived?: boolean | undefined;
  },
  enabled = true,
) {
  return useListDivisions(
    {
      limit: search.limit,
      ...(search.cursor ? { cursor: search.cursor } : {}),
      ...(search.q ? { q: search.q } : {}),
      ...(search.archived ? { archived: true } : {}),
    },
    { query: { enabled, placeholderData: keepPreviousData } },
  );
}

export function useDivision(divisionId: string) {
  return useGetDivision(divisionId);
}

type TeamsSearch = { cursor?: string | undefined; limit: PageSize; q?: string | undefined };

function teamsParams(divisionId: string, search: TeamsSearch) {
  return {
    division_id: divisionId,
    limit: search.limit,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...(search.q ? { q: search.q } : {}),
  };
}

export function useDivisionTeams(divisionId: string, search: TeamsSearch) {
  return useListTeams(teamsParams(divisionId, search), {
    query: { placeholderData: keepPreviousData },
  });
}

export function usePrefetchDivisionTeams(divisionId: string, search: TeamsSearch) {
  const { queryKey, queryFn } = getListTeamsQueryOptions(teamsParams(divisionId, search));
  usePrefetchQuery({ queryKey, queryFn: queryFn as Exclude<typeof queryFn, typeof skipToken> });
}

export function useTeam(teamId: string | undefined) {
  return useGetTeam(teamId ?? "", { query: { enabled: Boolean(teamId) } });
}

export function useTenant() {
  return useGetTenant();
}

export function storeTenant(queryClient: QueryClient, tenant: Tenant) {
  queryClient.setQueryData(getGetTenantQueryKey(), tenant);
}

export function invalidateDivisionLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListDivisionsQueryKey() });
}

export function invalidateTeamLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListTeamsQueryKey() });
}

export function storeDivision(queryClient: QueryClient, division: Division) {
  queryClient.setQueryData(getGetDivisionQueryKey(division.id), division);
  return invalidateDivisionLists(queryClient);
}

export function storeTeam(queryClient: QueryClient, team: TeamDetail) {
  queryClient.setQueryData(getGetTeamQueryKey(team.id), team);
  return Promise.all([
    invalidateTeamLists(queryClient),
    queryClient.invalidateQueries({ queryKey: getGetDivisionQueryKey(team.division_id) }),
    invalidateDivisionLists(queryClient),
  ]);
}

export async function refreshAfterArchiveChange(queryClient: QueryClient, division: Division) {
  await queryClient.cancelQueries({ queryKey: getGetDivisionQueryKey(division.id) });
  queryClient.setQueryData(getGetDivisionQueryKey(division.id), division);
  await queryClient.invalidateQueries({
    refetchType: "none",
    predicate: (query) => query.queryKey[0] !== getGetDivisionQueryKey(division.id)[0],
  });
  const keys = [
    getListDivisionsQueryKey(),
    meQueryOptions.queryKey,
    getGetDashboardOverviewQueryKey(),
    getGetDashboardWorkloadQueryKey(),
    getGetDashboardDurationsQueryKey(),
    getGetDashboardDivisionQueryKey(division.id),
    getListTeamsQueryKey(),
    getListPeopleQueryKey(),
    getListUsersQueryKey(),
    getListShareTargetsQueryKey(),
    getListObjectivesQueryKey(),
    getListKpisQueryKey(),
    getListProjectsQueryKey(),
    getListTasksQueryKey(),
    getListKnowledgeQueryKey(),
    getListMyTasksQueryKey(),
    getListMyReviewsQueryKey(),
  ];
  await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

export function fetchLatestDivision(queryClient: QueryClient, divisionId: string) {
  return queryClient.fetchQuery({
    queryKey: getGetDivisionQueryKey(divisionId),
    queryFn: ({ signal }) => getDivision(divisionId, { signal }),
    staleTime: 0,
  });
}

export function fetchLatestTeam(queryClient: QueryClient, teamId: string) {
  return queryClient.fetchQuery({
    queryKey: getGetTeamQueryKey(teamId),
    queryFn: ({ signal }) => getTeam(teamId, { signal }),
    staleTime: 0,
  });
}
