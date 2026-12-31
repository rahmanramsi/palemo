import type { HistoryState } from "@tanstack/react-router";

import { historyKeyOf } from "@/features/tasks/board/board-memory";
import { recallListSearch } from "@/shared/lib/list-memory";

export const taskModeValues = ["board", "list", "calendar"] as const;
export type TaskMode = (typeof taskModeValues)[number];

const CALENDAR_KEYS: readonly string[] = ["week", "month", "since", "day"];

export function switchedModeSearch(
  mode: TaskMode,
  current: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const kept = Object.entries(current).filter(
    ([key]) => mode === "calendar" || !CALENDAR_KEYS.includes(key),
  );
  return { ...Object.fromEntries(kept), mode };
}

const boardEntries = new Set<string>();
let shownMode: TaskMode | null = null;

export function noteShownMode(mode: TaskMode): void {
  shownMode = mode;
}

function lastMode(): TaskMode {
  if (shownMode) return shownMode;
  const { mode } = recallListSearch<{ mode?: unknown }>("/tasks", {});
  return taskModeValues.find((value) => value === mode) ?? "board";
}

export function modeToRestore(mode: TaskMode | undefined, state: HistoryState): TaskMode | null {
  const entry = historyKeyOf(state);
  if (mode !== undefined || boardEntries.has(entry)) return null;
  const last = lastMode();
  if (last !== "board") return last;
  if (entry) boardEntries.add(entry);
  return null;
}
