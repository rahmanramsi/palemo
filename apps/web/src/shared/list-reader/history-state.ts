import type { HistoryState } from "@tanstack/react-router";

declare module "@tanstack/react-router" {
  interface HistoryState {
    palemoListReader?: number;
    palemoAutoSelected?: boolean;
  }
}

type IndexedState = HistoryState & { __TSR_index?: number };

export const currentIndex = (state: IndexedState): number => state.__TSR_index ?? 0;

export function openedFromList(prev: IndexedState): HistoryState {
  return { palemoListReader: currentIndex(prev) + 1 };
}

export function steppedInReader(prev: HistoryState): HistoryState {
  return prev.palemoListReader === undefined ? {} : { palemoListReader: prev.palemoListReader };
}

export function selectedAutomatically(prev: HistoryState): HistoryState {
  return { ...steppedInReader(prev), palemoAutoSelected: true };
}
