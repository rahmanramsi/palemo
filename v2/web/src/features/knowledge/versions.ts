import { useInfiniteQuery, useQuery, type QueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import {
  getGetKnowledgeDocumentVersionFileUrl,
  getGetKnowledgeDocumentVersionQueryOptions,
  getListKnowledgeDocumentVersionsQueryKey,
  listKnowledgeDocumentVersions,
  restoreKnowledgeDocumentVersion,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeDocumentVersion } from "@/api/generated/model/knowledgeDocumentVersion";
import { documentFileName } from "@/features/knowledge/document";
import {
  invalidateKnowledgeLists,
  invalidateKnowledgeVersions,
  storeKnowledge,
} from "@/features/knowledge/queries";
import { nextCursorParam } from "@/shared/data-table/load-more";
import { downloadFile } from "@/shared/lib/download";

export const VERSION_PAGE_SIZE = 10;

export function useKnowledgeVersions(knowledgeId: string, enabled: boolean, namedOnly = false) {
  const params = namedOnly
    ? { limit: VERSION_PAGE_SIZE, named: true }
    : { limit: VERSION_PAGE_SIZE };
  return useInfiniteQuery({
    queryKey: [...getListKnowledgeDocumentVersionsQueryKey(knowledgeId, params), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listKnowledgeDocumentVersions(
        knowledgeId,
        { ...params, ...(pageParam ? { cursor: pageParam } : {}) },
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled,
  });
}

export function useKnowledgeVersion(knowledgeId: string, versionId: string | undefined) {
  return useQuery({
    ...getGetKnowledgeDocumentVersionQueryOptions(knowledgeId, versionId ?? ""),
    enabled: versionId !== undefined,
  });
}

export function downloadKnowledgeVersion(
  item: Pick<KnowledgeDetail, "id" | "title">,
  version: Pick<KnowledgeDocumentVersion, "id" | "number" | "media_type">,
) {
  const extension = version.media_type.includes("macroEnabled") ? "docm" : "docx";
  return downloadFile(
    getGetKnowledgeDocumentVersionFileUrl(item.id, version.id),
    documentFileName(`${item.title} v${version.number}`, extension),
  );
}

export async function restoreKnowledgeVersion(
  queryClient: QueryClient,
  item: Pick<KnowledgeDetail, "id" | "version">,
  versionId: string,
  idempotencyKey: string,
) {
  const next = await restoreKnowledgeDocumentVersion(item.id, versionId, {
    "Idempotency-Key": idempotencyKey,
    "If-Match": ifMatch(item.version),
  });
  storeKnowledge(queryClient, next);
  void invalidateKnowledgeLists(queryClient);
  void invalidateKnowledgeVersions(queryClient, item.id);
  return next;
}
