import type { TaskStatus } from "@/api/generated/model/taskStatus";

/** Done and rejected tasks cannot be changed (409 task_closed). */
export function isClosedStatus(status: TaskStatus): boolean {
  return status === "done" || status === "rejected";
}

/**
 * Statuses a normal PATCH may set from the current one (contract TaskUpdate.status: only
 * `todo`/`in_progress`; review/revision/done/rejected come from submit and review decisions).
 * The server's transition table decides; this only avoids offering moves it always refuses.
 */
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
