import type { Task } from "@/api/generated/model/task";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskMove } from "@/api/generated/model/taskMove";
import { placementAt, type Placement } from "@/features/tasks/board/board-model";
import type { TaskChanges } from "@/features/tasks/mutations";

export const TASK_UNDO_MS = 8000;

export type UndoRights = Pick<TaskDetail, "permissions"> &
  Partial<Pick<TaskDetail, "reviewers" | "reviewer_source">>;

export type TaskPlace = Pick<Task, "status" | "board_column_id">;

export function submittedReviewId(
  submit: boolean,
  changed: Pick<TaskDetail, "reviews">,
): string | null {
  if (!submit) return null;
  return changed.reviews.find((r) => r.status === "pending")?.id ?? null;
}

export type TaskValues = Pick<
  Task,
  "priority" | "project_id" | "kpi_id" | "assignees" | "start_date" | "due_date"
> &
  Partial<Pick<TaskDetail, "reviewers" | "reviewer_source">>;

export function originalPlacement(laneIds: readonly string[], taskId: string): Placement {
  const at = laneIds.indexOf(taskId);
  return at < 0 ? {} : placementAt(laneIds, taskId, at);
}

export function undoMoveBody(
  before: TaskPlace,
  after: TaskPlace,
  placement: Placement = {},
): TaskMove | null {
  const columnChanged = before.board_column_id !== after.board_column_id;
  if (before.board_column_id && columnChanged) {
    return { column_id: before.board_column_id, ...placement };
  }
  if (before.status !== after.status || columnChanged) {
    return { status: before.status, ...placement };
  }
  if (placement.after_id) return { after_id: placement.after_id, ...placement };
  if (placement.before_id) return { before_id: placement.before_id };
  return null;
}

export function assigneeIds(task: Pick<Task, "assignees">): string[] {
  return [...task.assignees]
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((a) => a.id);
}

export function ownReviewerIds(
  task: Partial<Pick<TaskDetail, "reviewers" | "reviewer_source">>,
): string[] | null {
  if (task.reviewer_source === undefined) return null;
  return task.reviewer_source === "task" ? (task.reviewers ?? []).map((r) => r.id) : [];
}

export type UndoablePatch =
  "pic" | "reviewer" | "priority" | "project" | "kpi" | "start_date" | "due_date";

function changedFieldCount(changes: TaskChanges): number {
  const { project_id: project, kpi_id: kpi, ...fields } = changes;
  const context = project !== undefined || kpi !== undefined;
  return Object.keys(fields).length + Number(context);
}

export function undoPatchBody(
  before: TaskValues,
  after: TaskValues,
  changes: TaskChanges,
): TaskChanges | null {
  if (changedFieldCount(changes) !== 1) return null;
  const body: TaskChanges = {};
  const beforeIds = assigneeIds(before);
  if (beforeIds.join(",") !== assigneeIds(after).join(",")) body.assignee_ids = beforeIds;
  const beforeReviewers = ownReviewerIds(before);
  const afterReviewers = ownReviewerIds(after);
  if (beforeReviewers && afterReviewers && beforeReviewers.join() !== afterReviewers.join()) {
    body.reviewer_ids = beforeReviewers;
  }
  if (before.priority !== after.priority) body.priority = before.priority;
  if (before.project_id !== after.project_id || before.kpi_id !== after.kpi_id) {
    body.project_id = before.project_id;
    body.kpi_id = before.kpi_id;
    body.undo_context_change = true;
  }
  if (before.start_date !== after.start_date) body.start_date = before.start_date;
  if (before.due_date !== after.due_date) body.due_date = before.due_date;
  return Object.keys(body).length > 0 ? body : null;
}

export function undoesOwnMoveToDone(before: TaskPlace, changed: TaskPlace & UndoRights): boolean {
  return (
    before.status !== "done" && changed.status === "done" && changed.permissions?.can_move === false
  );
}

export function canUndoMove(before: TaskPlace, changed: TaskPlace & UndoRights): boolean {
  const { permissions } = changed;
  if (undoesOwnMoveToDone(before, changed)) return true;
  if (permissions?.can_move !== true) return false;
  return before.status === changed.status || permissions.move_targets.includes(before.status);
}

function addsReviewer(ids: readonly string[], changed: UndoRights, userId: string | undefined) {
  if (!userId || !ids.includes(userId)) return false;
  return !(ownReviewerIds(changed) ?? []).includes(userId);
}

export function canUndoPatch(
  body: TaskChanges,
  changed: UndoRights,
  userId: string | undefined,
): boolean {
  const { permissions } = changed;
  const { reviewer_ids: reviewers, undo_context_change: context, ...fields } = body;
  if (reviewers && addsReviewer(reviewers, changed, userId)) return false;
  if (reviewers && permissions?.can_set_reviewers !== true) return false;
  if (context) return permissions?.can_change_context === true;
  return Object.keys(fields).length === 0 || permissions?.can_edit === true;
}

export function undoPatchKind(
  body: TaskChanges,
  after: Pick<Task, "kpi_id" | "project_id">,
): UndoablePatch | null {
  if (body.assignee_ids) return "pic";
  if (body.reviewer_ids) return "reviewer";
  if (body.priority) return "priority";
  if (body.undo_context_change) {
    return after.kpi_id || (body.kpi_id && !after.project_id) ? "kpi" : "project";
  }
  if ("start_date" in body) return "start_date";
  if ("due_date" in body) return "due_date";
  return null;
}
