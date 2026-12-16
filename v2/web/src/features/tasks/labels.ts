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
    default:
      return [];
  }
}

export type StatusMoveAction = "start" | "back_to_todo" | "reopen" | "mark_done";

export function statusMoveActions(
  status: TaskStatus,
  targets: readonly TaskStatus[],
): { action: StatusMoveAction; target: TaskStatus }[] {
  const out: { action: StatusMoveAction; target: TaskStatus }[] = [];
  if (status !== "in_progress" && targets.includes("in_progress")) {
    out.push({ action: "start", target: "in_progress" });
  }
  if (status !== "done" && targets.includes("done")) {
    out.push({ action: "mark_done", target: "done" });
  }
  if (status !== "todo" && targets.includes("todo")) {
    out.push({ action: isClosedStatus(status) ? "reopen" : "back_to_todo", target: "todo" });
  }
  return out;
}
