import type { TaskSnoozeState } from "@/api/generated/model/taskSnoozeState";

export function readsTaskSnooze(taskDivisionId: string, activeDivisionId: string | null): boolean {
  return activeDivisionId !== null && taskDivisionId === activeDivisionId;
}

export function markerUntil(state: TaskSnoozeState | undefined): string | null {
  return state?.snooze?.until ?? null;
}
