import { useSyncExternalStore } from "react";

import { readPreference, writePreference } from "@/app/preferences-storage";

const KEY = "palemo-task-properties";
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePropertiesPanelOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(
    subscribe,
    () => readPreference(KEY) !== "collapsed",
    () => true,
  );
  return [
    open,
    (next) => {
      writePreference(KEY, next ? "expanded" : "collapsed");
      listeners.forEach((listener) => listener());
    },
  ];
}
