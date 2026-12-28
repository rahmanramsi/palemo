import type { ListTasksDue } from "@/api/generated/model/listTasksDue";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { ListTasksSort } from "@/api/generated/model/listTasksSort";
import { uuid } from "@/shared/lib/search";

export const PIC_NONE = "none";

export const taskDueValues = [
  "overdue",
  "today",
  "week",
  "none",
] as const satisfies readonly ListTasksDue[];
export type TaskDue = (typeof taskDueValues)[number];

export const taskSortValues = [
  "due",
  "newest",
  "title",
] as const satisfies readonly ListTasksSort[];
export type TaskSort = (typeof taskSortValues)[number];

export type TaskFilters = {
  q?: string | undefined;
  due?: TaskDue | undefined;
  pic?: string | undefined;
  label?: string | undefined;
  project?: string | undefined;
  followed?: boolean | undefined;
};

export const picParam = {
  parse: (value: unknown): string | undefined =>
    value === PIC_NONE ? PIC_NONE : uuid.parse(value),
};

type FilterParams = Pick<
  ListTasksParams,
  "q" | "due" | "unassigned" | "assignee_id" | "label_id" | "project_id" | "followed"
>;

export function taskFilterParams(filters: TaskFilters): FilterParams {
  const params: FilterParams = {};
  if (filters.q) params.q = filters.q;
  if (filters.due) params.due = filters.due;
  if (filters.pic === PIC_NONE) params.unassigned = true;
  else if (filters.pic) params.assignee_id = filters.pic;
  if (filters.label) params.label_id = filters.label;
  if (filters.project) params.project_id = filters.project;
  if (filters.followed) params.followed = true;
  return params;
}

export function hasTaskFilters(filters: TaskFilters): boolean {
  return Boolean(filters.q || filters.due || filters.pic || filters.label || filters.project);
}

export function activeFilterCount(
  filters: TaskFilters,
  keys: readonly (keyof TaskFilters)[],
): number {
  return keys.filter((key) => Boolean(filters[key])).length;
}
