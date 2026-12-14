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
import type { Division } from "@/api/generated/model/division";
import type { Tenant } from "@/api/generated/model/tenant";
import type { TeamDetail } from "@/api/generated/model/teamDetail";
import type { PageSize } from "@/shared/lib/search";

export function useDivisionsList(
  search: { cursor?: string | undefined; limit: PageSize; q?: string | undefined },
  enabled = true,
) {
  return useListDivisions(
    {
      limit: search.limit,
      ...(search.cursor ? { cursor: search.cursor } : {}),
      ...(search.q ? { q: search.q } : {}),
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

/**
 * Start GET /teams from the route params while GET /divisions/{id} is still loading (no waterfall).
 * Same query key as useDivisionTeams, so the section reuses the response. No subscription here.
 */
export function usePrefetchDivisionTeams(divisionId: string, search: TeamsSearch) {
  const { queryKey, queryFn } = getListTeamsQueryOptions(teamsParams(divisionId, search));
  // The generated options type allows `skipToken`; these options never use it.
  usePrefetchQuery({ queryKey, queryFn: queryFn as Exclude<typeof queryFn, typeof skipToken> });
}

export function useTeam(teamId: string | undefined) {
  return useGetTeam(teamId ?? "", { query: { enabled: Boolean(teamId) } });
}

// ---------------------------------------------------------------------------------------------
// Tenant (organization settings). `Tenant.version` is the If-Match source for `PATCH /tenant`.

export function useTenant() {
  return useGetTenant();
}

/** Store a fresh tenant (PATCH response) so the next save uses its version. */
export function storeTenant(queryClient: QueryClient, tenant: Tenant) {
  queryClient.setQueryData(getGetTenantQueryKey(), tenant);
}

// ---------------------------------------------------------------------------------------------
// Cache helpers used by mutations.

export function invalidateDivisionLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListDivisionsQueryKey() });
}

export function invalidateTeamLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListTeamsQueryKey() });
}

/** Store a fresh division (mutation response) and refresh the divisions list. */
export function storeDivision(queryClient: QueryClient, division: Division) {
  queryClient.setQueryData(getGetDivisionQueryKey(division.id), division);
  return invalidateDivisionLists(queryClient);
}

/** Store a fresh team (mutation response) and refresh team lists (name, member count). */
export function storeTeam(queryClient: QueryClient, team: TeamDetail) {
  queryClient.setQueryData(getGetTeamQueryKey(team.id), team);
  return invalidateTeamLists(queryClient);
}

/** Refetch one division after 412: returns the latest record (new version for If-Match). */
export function fetchLatestDivision(queryClient: QueryClient, divisionId: string) {
  return queryClient.fetchQuery({
    queryKey: getGetDivisionQueryKey(divisionId),
    queryFn: ({ signal }) => getDivision(divisionId, { signal }),
    staleTime: 0,
  });
}

/** Refetch one team after 412. */
export function fetchLatestTeam(queryClient: QueryClient, teamId: string) {
  return queryClient.fetchQuery({
    queryKey: getGetTeamQueryKey(teamId),
    queryFn: ({ signal }) => getTeam(teamId, { signal }),
    staleTime: 0,
  });
}
