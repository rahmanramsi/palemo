import { useEffect } from "react";

import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";

const STORAGE_KEY = "palemo-review-scope";

type ScopedItem = Pick<ReviewQueueItem, "reviewer_scope">;

export function hasMixedScopes(items: readonly ScopedItem[]): boolean {
  return new Set(items.map((item) => item.reviewer_scope)).size > 1;
}

function readShown(): boolean | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === null ? null : value === "shown";
  } catch {
    return null;
  }
}

export function useScopeShown(
  items: readonly ScopedItem[] | undefined,
  expected: boolean,
): boolean {
  const shown = items ? hasMixedScopes(items) : (readShown() ?? expected);
  const known = items !== undefined && items.length > 0;
  useEffect(() => {
    if (!known) return;
    try {
      localStorage.setItem(STORAGE_KEY, shown ? "shown" : "hidden");
    } catch {}
  }, [known, shown]);
  return shown;
}
