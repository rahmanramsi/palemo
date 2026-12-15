import type { TaskStatus } from "@/api/generated/model/taskStatus";

export function isClosedStatus(status: TaskStatus): boolean {
  return status === "done" || status === "rejected";
}

export function manualStatusTargets(status: TaskStatus): ("todo" | "in_progress")[] {
  switch (status) {
    case "todo":
      return ["in_progress"];
    case "in_progress":
      return ["todo"];
    case "revision":
      return ["in_progress"];
    default:
      return [];
  }
}
