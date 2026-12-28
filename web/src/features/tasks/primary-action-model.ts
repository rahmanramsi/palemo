import type { TaskStatus } from "@/api/generated/model/taskStatus";

export type TaskPrimaryAction = "assign" | "submit" | "start" | "done";

export function taskPrimaryAction(input: {
  status: TaskStatus;
  decidable: boolean;
  canAssign: boolean;
  canSubmit: boolean;
  canStart: boolean;
  canFinish: boolean;
  isAssignee: boolean;
}): TaskPrimaryAction | null {
  if (input.decidable) return null;
  if (input.status === "rejected") return null;
  if (input.canAssign && !input.isAssignee) return "assign";
  if (input.canSubmit) return "submit";
  if (input.canStart && input.isAssignee) return "start";
  if (input.canFinish && input.isAssignee) return "done";
  if (input.canAssign) return "assign";
  return null;
}
