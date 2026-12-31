import type { FocusTarget, ListReaderGroup } from "@/shared/list-reader/types";

export type Folds = Readonly<Record<string, boolean>>;
export type StepDelta = -1 | 1;
export type KeyArea = "list" | "reader" | "page" | "other";
export type KeyCommand = "previous" | "next" | "close" | "leave-reader";

type Foldable = Pick<ListReaderGroup<unknown>, "id" | "label" | "collapsible" | "defaultCollapsed">;

export function isCollapsed(group: Foldable, folds: Folds): boolean {
  if (!group.collapsible || group.label === undefined) return false;
  return folds[group.id] ?? group.defaultCollapsed ?? false;
}

export function shownItems<T>(groups: readonly ListReaderGroup<T>[], folds: Folds): T[] {
  return groups.flatMap((group) => (isCollapsed(group, folds) ? [] : group.items));
}

export interface Position {
  key: string | null;
  index: number;
}

export function nextPosition(
  position: Position,
  keys: readonly string[],
  selectedKey: string | null,
): Position {
  const index = selectedKey === null ? 0 : keys.indexOf(selectedKey);
  if (index < 0) {
    return position.key === selectedKey ? position : { key: selectedKey, index: 0 };
  }
  return position.key === selectedKey && position.index === index
    ? position
    : { key: selectedKey, index };
}

export function stepKey(
  keys: readonly string[],
  fromKey: string | null,
  lastIndex: number,
  delta: StepDelta,
): string | null {
  const index = fromKey === null ? -1 : keys.indexOf(fromKey);
  if (index >= 0) return keys[index + delta] ?? null;
  const placeOfMissing = fromKey === null ? 0 : Math.min(lastIndex, keys.length);
  return keys[delta > 0 ? placeOfMissing : placeOfMissing - 1] ?? null;
}

export function keyCommand({
  key,
  area,
  single,
  open,
}: {
  key: string;
  area: KeyArea;
  single: boolean;
  open: boolean;
}): KeyCommand | null {
  const listHidden = single && open;
  const arrowsMove = !listHidden && (area === "list" || area === "page");
  if (key === "j" || (key === "ArrowDown" && arrowsMove)) return "next";
  if (key === "k" || (key === "ArrowUp" && arrowsMove)) return "previous";
  if (key !== "Escape") return null;
  if (listHidden) return "close";
  return area === "reader" ? "leave-reader" : null;
}

export function focusAfterChange({
  wanted,
  single,
  previousKey,
  selectedKey,
  focusInList,
}: {
  wanted: FocusTarget | null;
  single: boolean;
  previousKey: string | null;
  selectedKey: string | null;
  focusInList: boolean;
}): { target: FocusTarget; key: string } | null {
  if (selectedKey !== null) {
    if (wanted) return { target: wanted, key: selectedKey };
    if (single) return { target: "reader", key: selectedKey };
    return focusInList ? { target: "row", key: selectedKey } : null;
  }
  return single && previousKey !== null ? { target: "row", key: previousKey } : null;
}

export function stepsBackToList(currentIndex: number, openedIndex: number | undefined): number {
  if (openedIndex === undefined || openedIndex < 1 || openedIndex > currentIndex) return 0;
  return currentIndex - openedIndex + 1;
}

export function revealOffset(
  view: { top: number; bottom: number },
  row: { top: number; bottom: number },
): number {
  if (row.top < view.top) return row.top - view.top;
  if (row.bottom > view.bottom) return Math.min(row.bottom - view.bottom, row.top - view.top);
  return 0;
}
