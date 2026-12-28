import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { isClosedStatus } from "@/features/tasks/labels";

export const TASK_ATTACHMENTS_MAX = 20;

export type AttachmentSpaceTask = Pick<
  TaskDetail,
  "status" | "attachment_count" | "permissions" | "reviewer_source" | "reviewers"
>;

export function expectsAttachmentUpload(task: AttachmentSpaceTask, userId: string | null): boolean {
  if (isClosedStatus(task.status) || task.attachment_count >= TASK_ATTACHMENTS_MAX) return false;
  if (task.permissions?.can_label) return true;
  return task.reviewer_source === "task" && task.reviewers.some((r) => r.id === userId);
}
