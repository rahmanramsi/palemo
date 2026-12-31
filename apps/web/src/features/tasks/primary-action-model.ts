import type { Review } from "@/api/generated/model/review";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskStatus } from "@/api/generated/model/taskStatus";

export type TaskPrimaryAction = "assign" | "submit" | "done";

export function needsReview(
  task: Pick<TaskDetail, "status" | "review_required" | "revision_requested"> & {
    reviews: readonly Pick<Review, "status">[];
  },
): boolean {
  if (task.status === "done" && task.reviews[0]?.status === "approved") return false;
  return task.review_required || task.revision_requested;
}

export function taskPrimaryAction(input: {
  status: TaskStatus;
  decidable: boolean;
  needsReview: boolean;
  canAssign: boolean;
  canSubmit: boolean;
  canFinish: boolean;
  isAssignee: boolean;
}): TaskPrimaryAction | null {
  if (input.decidable || input.status === "review" || input.status === "rejected") return null;
  if (!input.isAssignee) return input.canAssign ? "assign" : null;
  if (input.needsReview) return input.canSubmit ? "submit" : null;
  return input.canFinish ? "done" : null;
}
