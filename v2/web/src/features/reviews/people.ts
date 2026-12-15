import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import type { TaskDetail } from "@/api/generated/model/taskDetail";

export function submitterIsOnlyPic(
  review: Pick<ReviewQueueItem, "submitted_by" | "task">,
  task: Pick<TaskDetail, "assignees"> | undefined,
): boolean {
  const submitterId = review.submitted_by.id;
  if (task) return task.assignees.length === 1 && task.assignees[0]?.id === submitterId;
  return review.task.assignee?.id === submitterId;
}
