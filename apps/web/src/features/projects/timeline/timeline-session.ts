import type { HistoryState } from "@tanstack/react-router";

import { historyKeyOf } from "@/features/tasks/board/board-memory";

const MAX_TIMELINES = 12;

export type TimelineSpot = { day: number; top: number };
export type TimelineMemory = {
  entry: string;
  spot: TimelineSpot | null;
  opened: string | null;
  folded: readonly string[];
  panel: boolean;
};

const memories = new Map<string, TimelineMemory>();

export function rememberTimeline(projectId: string, memory: TimelineMemory): void {
  memories.delete(projectId);
  memories.set(projectId, memory);
  const oldest = memories.keys().next().value;
  if (memories.size > MAX_TIMELINES && oldest !== undefined) memories.delete(oldest);
}

export function recallTimeline(projectId: string, state: HistoryState): TimelineMemory | null {
  const memory = memories.get(projectId);
  if (!memory) return null;
  const same = memory.entry !== "" && memory.entry === historyKeyOf(state);
  return same || state.palemoReturn ? memory : { ...memory, spot: null, opened: null };
}
