import type { Task } from "@/api/generated/model/task";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { planMove, type MovePlan } from "@/features/tasks/board/board-model";

export function planStatusChange(
  task: Pick<Task, "status" | "permissions">,
  target: TaskStatus,
  viewerCanApprove: boolean | null,
): MovePlan {
  if (task.status === "review" && viewerCanApprove !== null) {
    if (target === "done" && viewerCanApprove) return { kind: "decide", decision: "approve" };
    if (target === "rejected") return { kind: "decide", decision: "reject" };
  }
  return planMove(task, target);
}
