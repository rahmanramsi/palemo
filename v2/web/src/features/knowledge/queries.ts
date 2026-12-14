import { keepPreviousData, type QueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import {
  getGetKnowledgeQueryKey,
  getGetKnowledgeQueryOptions,
  getListKnowledgeQueryKey,
  useGetKnowledge,
  useListKnowledge,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { ListKnowledgeParams } from "@/api/generated/model/listKnowledgeParams";

export const knowledgeListRoute = getRouteApi("/_app/knowledge/");
export const knowledgeDetailRoute = getRouteApi("/_app/knowledge/$id/");
export const knowledgeEditRoute = getRouteApi("/_app/knowledge/$id/edit");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed id can never exist: show "not found" without a request. */
export function isKnowledgeId(value: string): boolean {
  return UUID_RE.test(value);
}

/**
 * GET /knowledge for the URL filters. `q` is already debounced into the URL; a superseded request
 * is aborted by React Query (the generated queryFn passes the signal) when the key changes.
 */
export function useKnowledgeList() {
  const search = knowledgeListRoute.useSearch();
  const params: ListKnowledgeParams = {
    limit: search.limit,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...(search.q ? { q: search.q } : {}),
    ...(search.kind ? { kind: search.kind } : {}),
    ...(search.division_id ? { division_id: search.division_id } : {}),
  };
  const query = useListKnowledge(params, { query: { placeholderData: keepPreviousData } });
  return { search, query };
}

/** GET /knowledge/{id} (404 for unreadable and other-tenant ids). */
export function useKnowledgeItem(id: string) {
  return useGetKnowledge(id, { query: { enabled: isKnowledgeId(id) } });
}

/** Refetch one item (after 412): the latest record with its current version. */
export function fetchLatestKnowledge(queryClient: QueryClient, id: string) {
  return queryClient.fetchQuery({ ...getGetKnowledgeQueryOptions(id), staleTime: 0 });
}

export function storeKnowledge(queryClient: QueryClient, item: KnowledgeDetail) {
  queryClient.setQueryData(getGetKnowledgeQueryKey(item.id), item);
}

export function forgetKnowledge(queryClient: QueryClient, id: string) {
  queryClient.removeQueries({ queryKey: getGetKnowledgeQueryKey(id), exact: true });
}

/** Every knowledge list page/filter (prefix of the generated key). */
export function invalidateKnowledgeLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListKnowledgeQueryKey() });
}
