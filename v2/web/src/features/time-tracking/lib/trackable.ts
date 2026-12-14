// Display-only rule for offering "Start timer" (the API decides: 403 timer_not_assignee,
// 409 task_closed / project_closed). Tiny on purpose: the static task-page slot imports it.
import type { TaskDetail } from "@/api/generated/model/taskDetail";

type TimerTask = Pick<TaskDetail, "status" | "permissions" | "context">;

const CLOSED_TASK: readonly string[] = ["done", "rejected"];
const CLOSED_PROJECT: readonly string[] = ["completed", "cancelled"];

/** Why no timer can run on this task, for the explanation next to the control (null = none). */
export function timerBlockReason(task: TimerTask): "project_closed" | "task_closed" | null {
  if (task.context.project_status && CLOSED_PROJECT.includes(task.context.project_status))
    return "project_closed";
  if (CLOSED_TASK.includes(task.status)) return "task_closed";
  return null;
}

/**
 * Start is offered only when `permissions.can_track_time` is true (contract: the caller is the
 * assignee, the task is not done/rejected, the project is open; `review` is allowed). The flag is
 * still optional in the contract: a response without it hides Start (fail closed).
 */
export function canStartTimer(task: TimerTask): boolean {
  if (timerBlockReason(task)) return false;
  return task.permissions?.can_track_time === true;
}
