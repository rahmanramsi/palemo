import { keepPreviousData, type QueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import {
  getGetKnowledgeQueryKey,
  getGetKnowledgeQueryOptions,
  getListKnowledgeDocumentVersionsQueryKey,
  getListKnowledgeQueryKey,
  getListRecentKnowledgeQueryKey,
  getListSharedKnowledgeQueryKey,
  useGetKnowledge,
  useListKnowledge,
  useListRecentKnowledge,
  useListSharedKnowledge,
} from "@/api/generated/endpoints/knowledge/knowledge";
import { useActiveDivisionId } from "@/app/active-division";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { ListKnowledgeParams } from "@/api/generated/model/listKnowledgeParams";

export const knowledgeListRoute = getRouteApi("/_app/knowledge/");
export const knowledgeDocumentRoute = getRouteApi("/_editor/knowledge/$id/");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isKnowledgeId(value: string): boolean {
  return UUID_RE.test(value);
}

export function useKnowledgeList() {
  const search = knowledgeListRoute.useSearch();
  const divisionId = useActiveDivisionId() ?? "";
  const params: ListKnowledgeParams = {
    division_id: divisionId,
    limit: search.limit,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...(search.q ? { q: search.q } : {}),
    ...(search.kind ? { kind: search.kind } : {}),
    ...(search.status ? { status: search.status } : {}),
    ...(search.comments === "open" ? { has_open_comments: true } : {}),
  };
  const shared = search.source === "shared";
  const ownQuery = useListKnowledge(params, {
    query: { placeholderData: keepPreviousData, enabled: !shared && Boolean(divisionId) },
  });
  const sharedQuery = useListSharedKnowledge(
    {
      limit: search.limit,
      ...(search.cursor ? { cursor: search.cursor } : {}),
      ...(search.q ? { q: search.q } : {}),
    },
    { query: { placeholderData: keepPreviousData, enabled: shared } },
  );
  return { search, query: shared ? sharedQuery : ownQuery, noDivision: !shared && !divisionId };
}

export function useKnowledgeItem(id: string) {
  return useGetKnowledge(id, { query: { enabled: isKnowledgeId(id) } });
}

export function fetchLatestKnowledge(queryClient: QueryClient, id: string) {
  return queryClient.fetchQuery({ ...getGetKnowledgeQueryOptions(id), staleTime: 0 });
}

export function storeKnowledge(queryClient: QueryClient, item: KnowledgeDetail) {
  queryClient.setQueryData(getGetKnowledgeQueryKey(item.id), item);
}

export function forgetKnowledge(queryClient: QueryClient, id: string) {
  queryClient.removeQueries({ queryKey: getGetKnowledgeQueryKey(id), exact: true });
}

export function invalidateKnowledgeLists(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: getListKnowledgeQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListSharedKnowledgeQueryKey() }),
  ]);
}

export function invalidateKnowledgeVersions(queryClient: QueryClient, knowledgeId: string) {
  const prefix = getListKnowledgeDocumentVersionsQueryKey(knowledgeId)[0];
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const head = query.queryKey[0];
      return typeof head === "string" && head.startsWith(prefix);
    },
  });
}

export function useRecentKnowledge() {
  return useListRecentKnowledge({ query: { staleTime: 30_000 } });
}

export function invalidateRecentKnowledge(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListRecentKnowledgeQueryKey() });
}
