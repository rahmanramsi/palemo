import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { ifMatch, isNotFoundError } from "@/api/client";
import {
  getGetKnowledgeDocumentMediaUrl,
  getGetKnowledgeDocumentVersionMediaUrl,
  getKnowledgeDocumentContent,
  getKnowledgeDocumentVersionContent,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { hasDocument } from "@/features/knowledge/document";
import type { StoredDocument } from "@/features/knowledge/document/editor/types";
import { ensureKnowledgeItem, fetchLatestKnowledge } from "@/features/knowledge/queries";

const MAX_READS = 3;
const KEEP_UNUSED_MS = 30_000;

export type OpenedContent = { document: StoredDocument; item: KnowledgeDetail };

export const emptyDocument: StoredDocument = {
  schema: 1,
  doc: { type: "doc", content: [{ type: "paragraph" }] },
};

class ContentUnreadableError extends Error {}

const contentKey = (id: string) => ["knowledge-content", id] as const;

type ReadContent = { document: StoredDocument; tag: string | null };

async function readOnce(id: string, signal: AbortSignal | undefined): Promise<ReadContent | null> {
  let tag: string | null = null;
  try {
    const { content } = await getKnowledgeDocumentContent(id, {
      ...(signal ? { signal } : {}),
      onResponseHeaders: (headers) => {
        tag = headers.get("ETag");
      },
    });
    return { document: content as StoredDocument, tag };
  } catch (error) {
    if (isNotFoundError(error)) return null;
    throw error;
  }
}

const fits = (content: ReadContent, item: KnowledgeDetail) =>
  content.tag === null || content.tag === ifMatch(item.version);

export async function readContent(
  queryClient: QueryClient,
  id: string,
  signal?: AbortSignal,
): Promise<OpenedContent> {
  let item = await ensureKnowledgeItem(queryClient, id);
  let content = hasDocument(item) ? await readOnce(id, signal) : null;
  for (let read = 1; ; read++) {
    if (!content && !hasDocument(item)) return { document: emptyDocument, item };
    if (content && (fits(content, item) || read > MAX_READS))
      return { document: content.document, item };
    if (read > MAX_READS) throw new ContentUnreadableError();
    item = await fetchLatestKnowledge(queryClient, id);
    if (!content || !fits(content, item)) content = await readOnce(id, signal);
  }
}

function contentOptions(queryClient: QueryClient, id: string) {
  return {
    queryKey: contentKey(id),
    queryFn: ({ signal }: { signal: AbortSignal }) => readContent(queryClient, id, signal),
    staleTime: "static" as const,
    gcTime: KEEP_UNUSED_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  };
}

export function prefetchContent(queryClient: QueryClient, id: string) {
  void queryClient.prefetchQuery(contentOptions(queryClient, id));
}

export function useOpenedContent(id: string, enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({ ...contentOptions(queryClient, id), enabled });
}

export function storeContent(queryClient: QueryClient, content: OpenedContent) {
  queryClient.setQueryData<OpenedContent>(contentKey(content.item.id), content);
}

export function forgetContent(queryClient: QueryClient, id: string) {
  queryClient.removeQueries({ queryKey: contentKey(id), exact: true });
}

export function useVersionContent(id: string, versionId: string | undefined) {
  return useQuery({
    queryKey: ["knowledge-version-content", id, versionId],
    queryFn: ({ signal }) =>
      getKnowledgeDocumentVersionContent(id, versionId ?? "", { signal }).then(
        ({ content }) => content as StoredDocument,
      ),
    enabled: versionId !== undefined,
    staleTime: "static",
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function mediaBaseOf(id: string, versionId?: string): string {
  return versionId === undefined
    ? getGetKnowledgeDocumentMediaUrl(id, "")
    : getGetKnowledgeDocumentVersionMediaUrl(id, versionId, "");
}
