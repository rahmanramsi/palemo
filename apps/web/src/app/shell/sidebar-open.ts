import { useSyncExternalStore } from "react";

import { readPreference, storageKeys, writePreference } from "@/app/preferences-storage";

export type FoldArea = "app" | "console";

const keyOf = {
  app: storageKeys.sidebar,
  console: storageKeys.sidebarConsole,
} as const satisfies Record<FoldArea, string>;

const listeners = new Set<() => void>();

export function sidebarOpenFrom(stored: string | null): boolean {
  return stored !== "closed";
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useSidebarOpen(area: FoldArea): [boolean, (open: boolean) => void] {
  const key = keyOf[area];
  const open = useSyncExternalStore(
    subscribe,
    () => sidebarOpenFrom(readPreference(key)),
    () => true,
  );
  const setOpen = (next: boolean) => {
    writePreference(key, next ? "open" : "closed");
    listeners.forEach((listener) => listener());
  };
  return [open, setOpen];
}
