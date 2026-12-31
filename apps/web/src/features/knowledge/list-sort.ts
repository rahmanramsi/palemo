import type { KnowledgeSort } from "@/api/generated/model/knowledgeSort";

export type SortColumn = "title" | "kind" | "updated_by" | "updated_at";
type Direction = "asc" | "desc";

export const defaultSort: KnowledgeSort = "updated_at_desc";

const firstDirection: Record<SortColumn, Direction> = {
  title: "asc",
  kind: "asc",
  updated_by: "asc",
  updated_at: "desc",
};

export function sortParts(sort: KnowledgeSort | undefined): { by: SortColumn; dir: Direction } {
  const value = sort ?? defaultSort;
  const cut = value.lastIndexOf("_");
  return { by: value.slice(0, cut) as SortColumn, dir: value.slice(cut + 1) as Direction };
}

export function nextSort(
  sort: KnowledgeSort | undefined,
  column: SortColumn,
): KnowledgeSort | undefined {
  const { by, dir } = sortParts(sort);
  const next = by === column ? (dir === "asc" ? "desc" : "asc") : firstDirection[column];
  const value: KnowledgeSort = `${column}_${next}`;
  return value === defaultSort ? undefined : value;
}
