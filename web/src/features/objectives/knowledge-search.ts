import { useListKnowledge } from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";

const KNOWLEDGE_PICKER_LIMIT = 20;

export function useKnowledgeSearch({
  q,
  open,
  divisionId,
}: {
  q: string;
  open: boolean;
  divisionId: string;
}) {
  const query = useListKnowledge(
    { division_id: divisionId, limit: KNOWLEDGE_PICKER_LIMIT, ...(q ? { q } : {}) },
    { query: { enabled: open && Boolean(divisionId), staleTime: 30_000 } },
  );
  const items: KnowledgeItem[] = query.data?.items ?? [];
  return {
    items: query.data ? items : undefined,
    isFetching: query.isFetching,
    error: query.error,
  };
}
