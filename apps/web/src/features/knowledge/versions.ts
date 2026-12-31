import { useInfiniteQuery, useQuery, type QueryClient } from "@tanstack/react-query";

import { createIdempotencyKey, ifMatch, isConflictError } from "@/api/client";
import {
  getGetKnowledgeDocumentVersionFileUrl,
  getGetKnowledgeDocumentVersionOriginalUrl,
  getGetKnowledgeDocumentVersionQueryOptions,
  getListKnowledgeDocumentVersionsQueryKey,
  listKnowledgeDocumentVersions,
  restoreKnowledgeDocumentVersion,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeDocumentVersion } from "@/api/generated/model/knowledgeDocumentVersion";
import type { KnowledgeOriginalFile } from "@/api/generated/model/knowledgeOriginalFile";
import { documentFileName } from "@/features/knowledge/document";
import { contentMark } from "@/features/knowledge/document/use-document-session";
import {
  fetchLatestKnowledge,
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
  version: Pick<KnowledgeDocumentVersion, "id" | "number">,
) {
  return downloadFile(
    getGetKnowledgeDocumentVersionFileUrl(item.id, version.id),
    documentFileName(`${item.title} v${version.number}`),
  );
}

export function downloadOriginalFile(
  item: Pick<KnowledgeDetail, "id" | "title">,
  versionId: string,
  original: KnowledgeOriginalFile,
) {
  const extension = original.media_type.includes("macroEnabled") ? "docm" : "docx";
  return downloadFile(
    getGetKnowledgeDocumentVersionOriginalUrl(item.id, versionId),
    documentFileName(item.title, extension),
  );
}

export async function restoreKnowledgeVersion(
  queryClient: QueryClient,
  item: KnowledgeDetail,
  versionId: string,
  idempotencyKey: string,
) {
  const restoreFrom = (version: number, key: string) =>
    restoreKnowledgeDocumentVersion(item.id, versionId, {
      "Idempotency-Key": key,
      "If-Match": ifMatch(version),
    });
  const next = await restoreFrom(item.version, idempotencyKey).catch(async (error: unknown) => {
    if (!isConflictError(error)) throw error;
    const now = await fetchLatestKnowledge(queryClient, item.id).catch(() => null);
    const opened = contentMark(item);
    if (now === null || opened === "" || contentMark(now) !== opened) throw error;
    return restoreFrom(now.version, createIdempotencyKey());
  });
  storeKnowledge(queryClient, next);
  void invalidateKnowledgeLists(queryClient);
  void invalidateKnowledgeVersions(queryClient, item.id);
  return next;
}
