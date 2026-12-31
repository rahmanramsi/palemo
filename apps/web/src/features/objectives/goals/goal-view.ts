import type { SearchMiddleware } from "@tanstack/react-router";

import type { GoalSearch } from "@/features/objectives/goals/goal-search";
import { LIST_SEARCH_PREFIX } from "@/shared/lib/list-memory-store";

const KEY = `${LIST_SEARCH_PREFIX}goal-view`;

export const goalFilterKeys = ["risk", "needs_checkin", "without_pic"] as const;
const viewKeys = ["group", "sort", ...goalFilterKeys] as const;

export type GoalView = Pick<GoalSearch, (typeof viewKeys)[number]>;

export function goalViewOf(search: GoalSearch): GoalView {
  return Object.fromEntries(
    viewKeys.flatMap((key) => (search[key] === undefined ? [] : [[key, search[key]]])),
  );
}

export function goalViewAfter(kept: GoalView, before: GoalView, now: GoalView): GoalView {
  if (viewKeys.every((key) => now[key] === undefined)) return {};
  const changed = viewKeys.filter((key) => before[key] !== now[key]);
  return goalViewOf({
    ...kept,
    ...Object.fromEntries(changed.map((key) => [key, now[key]])),
  });
}

function rememberedGoalView(): GoalView {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    return typeof kept === "object" && kept !== null ? goalViewOf(kept) : {};
  } catch {
    return {};
  }
}

export function rememberGoalView(before: GoalView, now: GoalView) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(goalViewAfter(rememberedGoalView(), before, now)));
  } catch {}
}

export function carryGoalView<TSearch extends GoalSearch>(): SearchMiddleware<TSearch> {
  return ({ search, next }) => {
    const result = next(search);
    return viewKeys.some((key) => result[key] !== undefined)
      ? result
      : { ...result, ...rememberedGoalView() };
  };
}
