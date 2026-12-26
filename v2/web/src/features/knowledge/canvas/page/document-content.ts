import { useQuery, type QueryClient, useQueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import {
  getGetKnowledgeDocumentMediaUrl,
  getGetKnowledgeDocumentVersionMediaUrl,
  getKnowledgeDocumentContent,
  getKnowledgeDocumentVersionContent,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { CanvasDocument } from "@/features/knowledge/canvas/editor-library";
import { fetchLatestKnowledge } from "@/features/knowledge/queries";

const MAX_READS = 3;
const KEEP_BETWEEN_PREFETCH_AND_SCREEN_MS = 10_000;

export type OpenedContent = { document: CanvasDocument; item: KnowledgeDetail };

async function readCurrentContent(
  queryClient: QueryClient,
  item: KnowledgeDetail,
  signal: AbortSignal,
): Promise<OpenedContent> {
  let known = item;
  for (let read = 1; ; read++) {
    let tag: string | null = null;
    const { content } = await getKnowledgeDocumentContent(item.id, {
      signal,
      onResponseHeaders: (headers) => {
        tag = headers.get("ETag");
      },
    });
    const opened = { document: content as CanvasDocument, item: known };
    if (tag === null || tag === ifMatch(known.version)) return opened;
    const latest = await fetchLatestKnowledge(queryClient, item.id);
    if (tag === ifMatch(latest.version)) return { ...opened, item: latest };
    if (read === MAX_READS) return opened;
    known = latest;
  }
}

function currentContentOptions(queryClient: QueryClient, item: KnowledgeDetail) {
  return {
    queryKey: ["knowledge-canvas-content", item.id, item.version],
    queryFn: ({ signal }: { signal: AbortSignal }) => readCurrentContent(queryClient, item, signal),
    staleTime: Infinity,
    gcTime: KEEP_BETWEEN_PREFETCH_AND_SCREEN_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  };
}

export function prefetchCurrentContent(queryClient: QueryClient, item: KnowledgeDetail) {
  void queryClient.prefetchQuery(currentContentOptions(queryClient, item));
}

export function useCurrentContent(item: KnowledgeDetail, enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({ ...currentContentOptions(queryClient, item), enabled });
}

export function useVersionContent(
  knowledgeId: string,
  versionId: string | undefined,
  wanted: boolean,
) {
  return useQuery({
    queryKey: ["knowledge-canvas-version-content", knowledgeId, versionId],
    queryFn: ({ signal }) =>
      getKnowledgeDocumentVersionContent(knowledgeId, versionId ?? "", { signal }),
    enabled: versionId !== undefined && wanted,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function mediaBaseOf(knowledgeId: string, versionId?: string): string {
  return versionId === undefined
    ? getGetKnowledgeDocumentMediaUrl(knowledgeId, "")
    : getGetKnowledgeDocumentVersionMediaUrl(knowledgeId, versionId, "");
}
