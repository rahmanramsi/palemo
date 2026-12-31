import type { Task } from "@/api/generated/model/task";
import type { TaskCreate } from "@/api/generated/model/taskCreate";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { isClosedStatus } from "@/features/tasks/labels";

export type SubtaskParent = Pick<
  TaskDetail,
  "id" | "division_id" | "parent_task_id" | "assignees" | "subtasks" | "permissions"
>;

export type ParentAction = "set" | "remove";

export function canCreateSubtask(task: SubtaskParent): boolean {
  return task.parent_task_id === null && task.permissions?.can_create_subtask === true;
}

export function showsSubtasks(task: SubtaskParent): boolean {
  if (task.parent_task_id !== null) return false;
  return task.subtasks.length > 0 || canCreateSubtask(task);
}

export function subtaskCreateBody(parent: SubtaskParent, title: string): TaskCreate {
  return {
    division_id: parent.division_id,
    parent_task_id: parent.id,
    title: title.trim(),
    assignee_ids: [...parent.assignees]
      .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
      .map((p) => p.id),
  };
}

export function mergeSubtasks(first: readonly Task[], more: readonly Task[]): Task[] {
  const seen = new Set<string>();
  const out: Task[] = [];
  for (const task of [...first, ...more]) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    out.push(task);
  }
  return out;
}

export function visibleSubtasks(
  parent: Pick<TaskDetail, "archived_at">,
  rows: readonly Task[],
): Task[] {
  if (parent.archived_at !== null) return [...rows];
  return rows.filter((row) => row.archived_at === null);
}

export function isSubtaskFinished(task: Pick<Task, "status">): boolean {
  return isClosedStatus(task.status);
}

export function parentActions(
  task: Pick<TaskDetail, "parent_task_id" | "permissions" | "subtasks">,
): ParentAction[] {
  if (task.permissions?.can_set_parent !== true) return [];
  if (task.parent_task_id !== null) return ["remove"];
  return task.subtasks.length === 0 ? ["set"] : [];
}

export function parentCandidates(
  task: Pick<TaskDetail, "id" | "division_id" | "parent_task_id">,
  rows: readonly Task[],
): Task[] {
  return rows.filter(
    (row) =>
      row.id !== task.id &&
      row.id !== task.parent_task_id &&
      row.division_id === task.division_id &&
      row.parent_task_id === null &&
      row.archived_at === null,
  );
}
