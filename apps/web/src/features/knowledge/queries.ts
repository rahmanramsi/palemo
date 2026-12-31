import { keepPreviousData, useInfiniteQuery, type QueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import {
  getGetKnowledgeQueryKey,
  getGetKnowledgeQueryOptions,
  getListKnowledgeDocumentVersionsQueryKey,
  getListKnowledgeQueryKey,
  getListRecentKnowledgeQueryKey,
  getListSharedKnowledgeQueryKey,
  listKnowledge,
  listSharedKnowledge,
  useGetKnowledge,
  useListRecentKnowledge,
} from "@/api/generated/endpoints/knowledge/knowledge";
import { useActiveDivisionId } from "@/app/active-division";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { ListKnowledgeParams } from "@/api/generated/model/listKnowledgeParams";
import type { ListSharedKnowledgeParams } from "@/api/generated/model/listSharedKnowledgeParams";
import { nextCursorParam } from "@/shared/data-table/load-more";

export const knowledgeListRoute = getRouteApi("/_app/knowledge/");
export const knowledgeDocumentRoute = getRouteApi("/_editor/knowledge/$id/");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isKnowledgeId(value: string): boolean {
  return UUID_RE.test(value);
}

const listPageSize = 50;

export function useKnowledgeList() {
  const { q, kind, status, comments, source } = knowledgeListRoute.useSearch();
  const divisionId = useActiveDivisionId() ?? "";
  const shared = source === "shared";
  const sharedParams: ListSharedKnowledgeParams = { limit: listPageSize, ...(q ? { q } : {}) };
  const ownParams: ListKnowledgeParams = {
    ...sharedParams,
    division_id: divisionId,
    ...(kind ? { kind } : {}),
    ...(status ? { status } : {}),
    ...(comments === "open" ? { has_open_comments: true } : {}),
  };
  const query = useInfiniteQuery({
    enabled: shared || Boolean(divisionId),
    queryKey: [
      ...(shared
        ? getListSharedKnowledgeQueryKey(sharedParams)
        : getListKnowledgeQueryKey(ownParams)),
      "infinite",
    ],
    queryFn: ({ pageParam, signal }) => {
      const cursor = pageParam ? { cursor: pageParam } : {};
      return shared
        ? listSharedKnowledge({ ...sharedParams, ...cursor }, { signal })
        : listKnowledge({ ...ownParams, ...cursor }, { signal });
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    placeholderData: keepPreviousData,
  });
  return { query, noDivision: !shared && !divisionId };
}

export function useKnowledgeItem(id: string) {
  return useGetKnowledge(id, { query: { enabled: isKnowledgeId(id) } });
}

export function prefetchKnowledgeItem(queryClient: QueryClient, id: string) {
  return queryClient.prefetchQuery({ ...getGetKnowledgeQueryOptions(id), staleTime: 30_000 });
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
  return queryClient.invalidateQueries({
    queryKey: getListRecentKnowledgeQueryKey(),
    refetchType: "all",
  });
}
