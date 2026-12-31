import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";

export interface KnowledgeSections {
  recent: KnowledgeItem[];
  others: KnowledgeItem[];
}

export function knowledgeSections(
  recents: readonly KnowledgeItem[],
  documents: readonly KnowledgeItem[],
  recentOrder: readonly string[],
): KnowledgeSections {
  const latest = new Map([...recents, ...documents].map((item) => [item.id, item]));
  const recent = recentOrder.flatMap((id) => latest.get(id) ?? []);
  const shownAsRecent = new Set(recent.map((item) => item.id));
  return { recent, others: documents.filter((item) => !shownAsRecent.has(item.id)) };
}
