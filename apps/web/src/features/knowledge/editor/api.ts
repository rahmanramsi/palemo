import type { QueryClient } from "@tanstack/react-query";

import { createIdempotencyKey, ifMatch } from "@/api/client";
import {
  getCloseKnowledgeEditorUrl,
  importKnowledge,
  createKnowledgeDocumentVersion,
  putKnowledgeDocument,
  putKnowledgeDocumentContent,
  recordKnowledgeOpen,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeCanvasContent } from "@/api/generated/model/knowledgeCanvasContent";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import {
  invalidateKnowledgeLists,
  invalidateKnowledgeVersions,
  invalidateRecentKnowledge,
  storeKnowledge,
} from "@/features/knowledge/queries";

export async function autosaveContent(
  queryClient: QueryClient,
  item: Pick<KnowledgeDetail, "id" | "version">,
  content: KnowledgeCanvasContent,
) {
  const next = await putKnowledgeDocumentContent(
    item.id,
    content,
    { "If-Match": ifMatch(item.version) },
    { autosave: true },
  );
  storeKnowledge(queryClient, next);
  return next;
}

export async function importWordFile(
  queryClient: QueryClient,
  item: Pick<KnowledgeDetail, "id" | "version">,
  file: Blob,
) {
  const next = await putKnowledgeDocument(item.id, file, { "If-Match": ifMatch(item.version) });
  storeKnowledge(queryClient, next);
  void invalidateKnowledgeLists(queryClient);
  void invalidateKnowledgeVersions(queryClient, item.id);
  return next;
}

const MAX_FILE_NAME = 1000;

export async function createFromWordFile(
  queryClient: QueryClient,
  divisionId: string,
  file: File,
  idempotencyKey: string,
  signal: AbortSignal,
) {
  try {
    const item = await importKnowledge(
      file,
      { division_id: divisionId, file_name: file.name.slice(-MAX_FILE_NAME) },
      { "Idempotency-Key": idempotencyKey },
      { signal },
    );
    storeKnowledge(queryClient, item);
    return item;
  } finally {
    void invalidateKnowledgeLists(queryClient);
  }
}

export async function saveNamedVersion(
  queryClient: QueryClient,
  item: Pick<KnowledgeDetail, "id" | "version">,
  name: string,
  idempotencyKey: string,
) {
  const next = await createKnowledgeDocumentVersion(
    item.id,
    { "Idempotency-Key": idempotencyKey, "If-Match": ifMatch(item.version) },
    { name },
  );
  storeKnowledge(queryClient, next);
  void invalidateKnowledgeVersions(queryClient, item.id);
  return next;
}

export type CloseOutcome = { discarded: boolean; item: KnowledgeDetail | null };

const NOT_CLOSED: CloseOutcome = { discarded: false, item: null };

export function closeEditorSession(queryClient: QueryClient, id: string): Promise<CloseOutcome> {
  return fetch(getCloseKnowledgeEditorUrl(id), {
    method: "POST",
    credentials: "same-origin",
    keepalive: true,
    headers: { "Idempotency-Key": createIdempotencyKey(), Accept: "application/json" },
  })
    .then(async (response) => {
      if (!response.ok) return NOT_CLOSED;
      const result = (await response.json()) as CloseOutcome;
      if (result.item) storeKnowledge(queryClient, result.item);
      return result;
    })
    .catch(() => NOT_CLOSED)
    .finally(() => {
      void invalidateKnowledgeLists(queryClient);
      void invalidateRecentKnowledge(queryClient);
      void invalidateKnowledgeVersions(queryClient, id);
    });
}

export function rememberOpened(queryClient: QueryClient, id: string) {
  recordKnowledgeOpen(id)
    .then(() => invalidateRecentKnowledge(queryClient))
    .catch(() => undefined);
}
