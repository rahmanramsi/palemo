import { keepPreviousData, type QueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import {
  getGetUserQueryKey,
  getGetUserQueryOptions,
  getListUsersQueryKey,
  useListUsers,
} from "@/api/generated/endpoints/users/users";
import type { ListUsersParams } from "@/api/generated/model/listUsersParams";
import type { User } from "@/api/generated/model/user";

export const usersRoute = getRouteApi("/_app/admin/users");

export function useUsersList() {
  const search = usersRoute.useSearch();
  const params: ListUsersParams = {
    limit: search.limit,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...(search.q ? { q: search.q } : {}),
    ...(search.role ? { tenant_role: search.role } : {}),
    ...(search.status ? { status: search.status } : {}),
    ...(search.division_id ? { division_id: search.division_id } : {}),
    ...(search.ecopa_linked !== undefined ? { ecopa_linked: search.ecopa_linked } : {}),
  };
  const query = useListUsers(params, { query: { placeholderData: keepPreviousData } });
  return { search, query };
}

export function invalidateUserLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
}

export function storeUser(queryClient: QueryClient, user: User) {
  queryClient.setQueryData(getGetUserQueryKey(user.id), user);
  return invalidateUserLists(queryClient);
}

export function fetchLatestUser(queryClient: QueryClient, userId: string) {
  return queryClient.fetchQuery({ ...getGetUserQueryOptions(userId), staleTime: 0 });
}
