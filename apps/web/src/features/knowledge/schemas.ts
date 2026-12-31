import type { KnowledgeShareInput } from "@/api/generated/model/knowledgeShareInput";

export const TITLE_MAX = 200;
export const SHARES_MAX = 50;

export function sameShares(
  a: readonly KnowledgeShareInput[],
  b: readonly KnowledgeShareInput[],
): boolean {
  if (a.length !== b.length) return false;
  const keys = new Set(a.map((s) => `${s.type}:${s.id}`));
  return b.every((s) => keys.has(`${s.type}:${s.id}`));
}
