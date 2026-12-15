import type { Task } from "@/api/generated/model/task";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { manualStatusTargets } from "@/features/tasks/labels";

export const BOARD_PAGE_SIZE = 50;

export const boardColumns = ["todo", "in_progress", "review", "revision", "done"] as const;
export const boardColumnsWithRejected = [...boardColumns, "rejected"] as const;

export type BoardScope = {
  project_id?: string;
  assignee_id?: string;
  division_id?: string;
};

export type MovePlan =
  | { kind: "none" }
  | { kind: "status"; status: "todo" | "in_progress" }
  | { kind: "submit" }
  | { kind: "decide"; decision: "approve" | "request_revision" | "reject" }
  | { kind: "refuse"; reason: RefuseReason };

export type RefuseReason =
  | "closed"
  | "in_review"
  | "no_status_permission"
  | "no_submit_permission"
  | "needs_review"
  | "not_allowed";

const decisionFor: Partial<Record<TaskStatus, "approve" | "request_revision" | "reject">> = {
  done: "approve",
  revision: "request_revision",
  rejected: "reject",
};

export function planMove(task: Pick<Task, "status" | "permissions">, target: TaskStatus): MovePlan {
  if (task.status === target) return { kind: "none" };
  if (task.status === "done" || task.status === "rejected")
    return { kind: "refuse", reason: "closed" };
  const decision = decisionFor[target];
  if (decision) {
    return task.status === "review"
      ? { kind: "decide", decision }
      : { kind: "refuse", reason: "needs_review" };
  }
  if (task.status === "review") return { kind: "refuse", reason: "in_review" };
  if (target === "review") {
    return task.permissions?.can_submit === true
      ? { kind: "submit" }
      : { kind: "refuse", reason: "no_submit_permission" };
  }
  if (target === "todo" || target === "in_progress") {
    if (task.permissions?.can_change_status !== true)
      return { kind: "refuse", reason: "no_status_permission" };
    return manualStatusTargets(task.status).includes(target)
      ? { kind: "status", status: target }
      : { kind: "refuse", reason: "not_allowed" };
  }
  return { kind: "refuse", reason: "not_allowed" };
}
