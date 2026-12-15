import type { QueryClient } from "@tanstack/react-query";

import { createIdempotencyKey, ifMatch } from "@/api/client";
import {
  getCloseKnowledgeEditorUrl,
  createKnowledgeDocumentVersion,
  putKnowledgeDocument,
  recordKnowledgeOpen,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import {
  invalidateKnowledgeLists,
  invalidateKnowledgeVersions,
  invalidateRecentKnowledge,
  storeKnowledge,
} from "@/features/knowledge/queries";

export async function autosaveDocument(
  queryClient: QueryClient,
  item: Pick<KnowledgeDetail, "id" | "version">,
  bytes: Blob,
) {
  const next = await putKnowledgeDocument(
    item.id,
    bytes,
    { "If-Match": ifMatch(item.version) },
    { autosave: true },
  );
  storeKnowledge(queryClient, next);
  return next;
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

export type CloseOutcome = { discarded: boolean };

export function closeEditorSession(queryClient: QueryClient, id: string): Promise<CloseOutcome> {
  return fetch(getCloseKnowledgeEditorUrl(id), {
    method: "POST",
    credentials: "same-origin",
    keepalive: true,
    headers: { "Idempotency-Key": createIdempotencyKey(), Accept: "application/json" },
  })
    .then(async (response) => {
      if (!response.ok) return { discarded: false };
      const result = (await response.json()) as {
        discarded: boolean;
        item: KnowledgeDetail | null;
      };
      if (result.item) storeKnowledge(queryClient, result.item);
      return { discarded: result.discarded };
    })
    .catch(() => ({ discarded: false }))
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
