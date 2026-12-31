import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { Task } from "@/api/generated/model/task";
import { BOARD_PAGE_SIZE } from "@/features/tasks/board/board-model";
import { taskFilterParams, type TaskFilters } from "@/features/tasks/filters/filter-model";
import { addDays } from "@/shared/lib/org-date";
import { isoWeekdayOf } from "@/shared/tasks/recurrence-rule";

export const LIST_SUFFIX = "task-list";

export const dueGroups = ["overdue", "today", "week", "later", "none"] as const;
export type DueGroup = (typeof dueGroups)[number];

export function dueGroupOf(dueDate: string | null, today: string): DueGroup {
  if (!dueDate) return "none";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  return dueDate <= addDays(today, 7 - isoWeekdayOf(today)) ? "week" : "later";
}

export type TaskGroup = { id: DueGroup; tasks: Task[]; count: string };

export function groupByDue(
  tasks: readonly Task[],
  today: string,
  complete: boolean,
): readonly TaskGroup[] {
  const last = tasks.at(-1);
  const unfinished = complete || !last ? null : dueGroupOf(last.due_date, today);
  return dueGroups.flatMap((id) => {
    const inGroup = tasks.filter((task) => dueGroupOf(task.due_date, today) === id);
    if (inGroup.length === 0) return [];
    return [{ id, tasks: inGroup, count: `${inGroup.length}${id === unfinished ? "+" : ""}` }];
  });
}

export function openListParams(divisionId: string, filters: TaskFilters): ListTasksParams {
  return {
    division_id: divisionId,
    ...taskFilterParams(filters),
    open: true,
    sort: "due",
    limit: BOARD_PAGE_SIZE,
  };
}
