import type { TaskStatus } from "@/api/generated/model/taskStatus";

export function isClosedStatus(status: TaskStatus): boolean {
  return status === "done" || status === "rejected";
}
