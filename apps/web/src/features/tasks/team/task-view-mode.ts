import type { HistoryState } from "@tanstack/react-router";

import { historyKeyOf } from "@/features/tasks/board/board-memory";
import { recallListSearch } from "@/shared/lib/list-memory";

export const taskModeValues = ["board", "list"] as const;
export type TaskMode = (typeof taskModeValues)[number];

const boardEntries = new Set<string>();
let shownMode: TaskMode | null = null;

export function noteShownMode(mode: TaskMode): void {
  shownMode = mode;
}

function lastMode(): TaskMode {
  if (shownMode) return shownMode;
  return recallListSearch<{ mode?: unknown }>("/tasks", {}).mode === "list" ? "list" : "board";
}

export function modeToRestore(mode: TaskMode | undefined, state: HistoryState): TaskMode | null {
  const entry = historyKeyOf(state);
  if (mode !== undefined || boardEntries.has(entry)) return null;
  if (lastMode() === "list") return "list";
  if (entry) boardEntries.add(entry);
  return null;
}
