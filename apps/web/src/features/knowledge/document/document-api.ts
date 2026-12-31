import type { QueryClient } from "@tanstack/react-query";

import { createIdempotencyKey, ifMatch, isConflictError, isProblem } from "@/api/client";
import {
  getCloseKnowledgeEditorUrl,
  createKnowledgeDocumentVersion,
  putKnowledgeDocument,
  putKnowledgeDocumentContent,
  recordKnowledgeOpen,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeContent } from "@/api/generated/model/knowledgeContent";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import {
  fetchLatestKnowledge,
  invalidateKnowledgeLists,
  invalidateKnowledgeVersions,
  invalidateRecentKnowledge,
  storeKnowledge,
} from "@/features/knowledge/queries";

export async function autosaveContent(
  queryClient: QueryClient,
  item: Pick<KnowledgeDetail, "id" | "version">,
  content: KnowledgeContent,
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
  title: string,
) {
  const next = await putKnowledgeDocument(
    item.id,
    file,
    { "If-Match": ifMatch(item.version) },
    { title },
  );
  storeKnowledge(queryClient, next);
  void invalidateKnowledgeLists(queryClient);
  void invalidateKnowledgeVersions(queryClient, item.id);
  return next;
}

const KEEP_ATTEMPTS = 3;

export async function saveVersion(
  queryClient: QueryClient,
  item: Pick<KnowledgeDetail, "id" | "version">,
  idempotencyKey: string,
  name?: string,
) {
  const next = await createKnowledgeDocumentVersion(
    item.id,
    { "Idempotency-Key": idempotencyKey, "If-Match": ifMatch(item.version) },
    name === undefined ? {} : { name },
  );
  storeKnowledge(queryClient, next);
  void invalidateKnowledgeVersions(queryClient, item.id);
  return next;
}

export async function keepServerText(
  queryClient: QueryClient,
  id: string,
): Promise<KnowledgeDetail> {
  for (let attempt = 1; ; attempt++) {
    const now = await fetchLatestKnowledge(queryClient, id);
    if (now.working_copy === null) return now;
    try {
      return await saveVersion(queryClient, now, createIdempotencyKey());
    } catch (error) {
      if (isProblem(error, "nothing_to_version")) return now;
      if (!isConflictError(error) || attempt === KEEP_ATTEMPTS) throw error;
    }
  }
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
