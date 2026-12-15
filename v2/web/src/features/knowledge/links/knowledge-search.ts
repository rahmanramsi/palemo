import { useListKnowledge } from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";

export const KNOWLEDGE_PICKER_LIMIT = 20;

export function useKnowledgeSearch({
  q,
  open,
  divisionId,
}: {
  q: string;
  open: boolean;
  divisionId?: string | undefined;
}) {
  const query = useListKnowledge(
    { limit: KNOWLEDGE_PICKER_LIMIT, ...(q ? { q } : {}) },
    { query: { enabled: open, staleTime: 30_000 } },
  );
  const items: KnowledgeItem[] = query.data?.items ?? [];
  const sorted =
    divisionId && !q
      ? [...items].sort(
          (a, b) => Number(b.division_id === divisionId) - Number(a.division_id === divisionId),
        )
      : items;
  return {
    items: query.data ? sorted : undefined,
    isFetching: query.isFetching,
    error: query.error,
  };
}
