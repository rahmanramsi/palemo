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
import {
  invalidateKnowledgeLists,
  invalidateRecentKnowledge,
  storeKnowledge,
} from "@/features/knowledge/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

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

export type KnowledgeChanges = Partial<
  Pick<KnowledgeUpdate, "kind" | "title" | "shares" | "status">
>;

export function usePatchKnowledge() {
  const queryClient = useQueryClient();
  const mutation = useUpdateKnowledge({
    mutation: {
      onSuccess: (item) => {
        storeKnowledge(queryClient, item);
        void invalidateRecentKnowledge(queryClient);
        return invalidateKnowledgeLists(queryClient);
      },
    },
  });
  const patch = (item: Pick<KnowledgeDetail, "id" | "version">, data: KnowledgeChanges) =>
    mutation.mutateAsync({
      knowledgeId: item.id,
      data: data as KnowledgeUpdate,
      headers: { "If-Match": ifMatch(item.version) },
    });
  return { patch, isPending: mutation.isPending };
}

export function useDeleteKnowledge() {
  const queryClient = useQueryClient();
  const mutation = useDeleteKnowledgeMutation();
  const remove = async (item: Pick<KnowledgeDetail, "id" | "version">) => {
    await mutation.mutateAsync({
      knowledgeId: item.id,
      headers: { "If-Match": ifMatch(item.version) },
    });
    void invalidateKnowledgeLists(queryClient);
    void invalidateRecentKnowledge(queryClient);
  };
  return { remove, isPending: mutation.isPending };
}
