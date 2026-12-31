import { useSyncExternalStore } from "react";

import { LIST_SEARCH_PREFIX } from "@/shared/lib/list-memory-store";

type Folds = Readonly<Record<string, boolean>>;

const KEY = `${LIST_SEARCH_PREFIX}goal-folds`;
const FOLDS_MAX = 2000;
const listeners = new Set<() => void>();
const none: Folds = {};
let last: { text: string; folds: Folds } | null = null;

function storedText(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

function readFolds(): Folds {
  const text = storedText();
  if (text === "") return none;
  if (last?.text === text) return last.folds;
  try {
    last = { text, folds: JSON.parse(text) as Folds };
    return last.folds;
  } catch {
    return none;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setGoalFolds(changes: Folds) {
  const entries = Object.entries({ ...readFolds(), ...changes }).slice(-FOLDS_MAX);
  try {
    sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    return;
  }
  listeners.forEach((listener) => listener());
}

export function useGoalFolds(): Folds {
  return useSyncExternalStore(subscribe, readFolds, () => none);
}
