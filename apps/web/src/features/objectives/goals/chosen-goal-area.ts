import type { SearchMiddleware } from "@tanstack/react-router";

import { isRecordId } from "@/shared/detail/record-id";
import { LIST_SEARCH_PREFIX } from "@/shared/lib/list-memory-store";

const KEY = `${LIST_SEARCH_PREFIX}goal-area`;

export function chosenGoalArea(): string | undefined {
  try {
    const id = sessionStorage.getItem(KEY) ?? undefined;
    return isRecordId(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

export function chooseGoalArea(divisionId: string | null) {
  try {
    if (divisionId) sessionStorage.setItem(KEY, divisionId);
    else sessionStorage.removeItem(KEY);
  } catch {}
}

export function carryGoalArea<
  TSearch extends { division?: string | undefined },
>(): SearchMiddleware<TSearch> {
  return ({ search, next }) => {
    const result = next(search);
    const division = result.division ?? chosenGoalArea();
    return division ? { ...result, division } : result;
  };
}
