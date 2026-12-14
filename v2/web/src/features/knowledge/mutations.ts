import { useQueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import {
  useCreateKnowledge as useCreateKnowledgeMutation,
  useDeleteKnowledge as useDeleteKnowledgeMutation,
  useUpdateKnowledge,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeCreate } from "@/api/generated/model/knowledgeCreate";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeUpdate } from "@/api/generated/model/knowledgeUpdate";
import { invalidateKnowledgeLists, storeKnowledge } from "@/features/knowledge/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

/** POST /knowledge with an Idempotency-Key (a retry of the same payload reuses it). */
export function useCreateKnowledge() {
  const queryClient = useQueryClient();
  const mutation = useCreateKnowledgeMutation({
    mutation: {
      onSuccess: (item) => {
        storeKnowledge(queryClient, item);
        return invalidateKnowledgeLists(queryClient);
      },
    },
  });
  return useIdempotentAction((data: KnowledgeCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}

/** Fields an edit may change; collected field by field (W3: only what the user changed). */
export type KnowledgeChanges = Partial<
  Pick<KnowledgeUpdate, "kind" | "title" | "body_markdown" | "shares">
>;

/** PATCH /knowledge/{id} with If-Match from the item version; 412 → "Load latest version". */
export function usePatchKnowledge() {
  const queryClient = useQueryClient();
  const mutation = useUpdateKnowledge({
    mutation: {
      onSuccess: (item) => {
        storeKnowledge(queryClient, item);
        return invalidateKnowledgeLists(queryClient);
      },
    },
  });
  const patch = (item: Pick<KnowledgeDetail, "id" | "version">, data: KnowledgeChanges) =>
    mutation.mutateAsync({
      knowledgeId: item.id,
      // Callers send at least one field (KnowledgeUpdate has minProperties: 1).
      data: data as KnowledgeUpdate,
      headers: { "If-Match": ifMatch(item.version) },
    });
  return { patch, isPending: mutation.isPending };
}

/** DELETE /knowledge/{id} (soft delete) with If-Match. */
export function useDeleteKnowledge() {
  const queryClient = useQueryClient();
  const mutation = useDeleteKnowledgeMutation();
  const remove = async (item: Pick<KnowledgeDetail, "id" | "version">) => {
    await mutation.mutateAsync({
      knowledgeId: item.id,
      headers: { "If-Match": ifMatch(item.version) },
    });
    // The cached detail is dropped by the caller AFTER it navigated away (else the open page
    // would refetch it and flash "not found").
    void invalidateKnowledgeLists(queryClient);
  };
  return { remove, isPending: mutation.isPending };
}
