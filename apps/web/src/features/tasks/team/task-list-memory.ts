import type { HistoryState } from "@tanstack/react-router";

import { historyKeyOf } from "@/features/tasks/board/board-memory";

export type ListPosition = {
  entry: string;
  top: number;
  openedTask: string | null;
  folded: Readonly<Record<string, boolean>>;
};

const MAX_LISTS = 12;
const positions = new Map<string, ListPosition>();

export function rememberTaskList(list: string, position: ListPosition): void {
  positions.delete(list);
  positions.set(list, position);
  const oldest = positions.keys().next().value;
  if (positions.size > MAX_LISTS && oldest !== undefined) positions.delete(oldest);
}

export function recallTaskList(list: string, state: HistoryState): ListPosition | null {
  const position = positions.get(list);
  if (!position) return null;
  const sameEntry = position.entry !== "" && position.entry === historyKeyOf(state);
  return sameEntry || state.palemoReturn ? position : null;
}
