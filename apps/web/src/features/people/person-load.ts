import type { Task } from "@/api/generated/model/task";
import { dueInfo } from "@/shared/display/due-date";

export type OverdueTally = { count: number; more: boolean };

export function overdueTally(
  tasksByDueDate: readonly Pick<Task, "due_date">[],
  hasNextPage: boolean,
  timeZone?: string,
): OverdueTally {
  const count = tasksByDueDate.filter(
    (task) => dueInfo(task.due_date, timeZone).state === "overdue",
  ).length;
  return { count, more: hasNextPage && count === tasksByDueDate.length };
}
