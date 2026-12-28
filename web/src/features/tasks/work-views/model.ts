import type { TaskFilters } from "@/features/tasks/filters/filter-model";

export const taskViewParamValues = ["assigned", "followed"] as const;
export type TaskViewParam = (typeof taskViewParamValues)[number];

export const workViewIds = ["all", "assigned", "followed"] as const;
export type WorkViewId = (typeof workViewIds)[number];

export function workViewOf(param: unknown): WorkViewId {
  return param === "assigned" || param === "followed" ? param : "all";
}

export function workViewSearch(view: WorkViewId): { view?: TaskViewParam } {
  return view === "all" ? {} : { view };
}

export function lockedFilterKeys(view: WorkViewId): readonly (keyof TaskFilters)[] {
  return view === "assigned" ? ["pic"] : [];
}

export function workViewFilters(
  view: WorkViewId,
  filters: TaskFilters,
  viewerId: string,
): TaskFilters {
  if (view === "assigned") return { ...filters, pic: viewerId };
  if (view === "followed") return { ...filters, followed: true };
  return filters;
}
