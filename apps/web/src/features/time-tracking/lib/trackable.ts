import type { TaskDetail } from "@/api/generated/model/taskDetail";

type TimerTask = Pick<TaskDetail, "status" | "permissions" | "context">;

const CLOSED_TASK: readonly string[] = ["done", "rejected"];
const CLOSED_PROJECT: readonly string[] = ["completed", "cancelled"];

export function timerBlockReason(task: TimerTask): "project_closed" | "task_closed" | null {
  if (task.context.project_status && CLOSED_PROJECT.includes(task.context.project_status))
    return "project_closed";
  if (CLOSED_TASK.includes(task.status)) return "task_closed";
  return null;
}

export function canStartTimer(task: TimerTask): boolean {
  if (timerBlockReason(task)) return false;
  return task.permissions?.can_track_time === true;
}
