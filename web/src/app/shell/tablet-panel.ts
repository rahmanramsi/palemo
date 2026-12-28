import { useSyncExternalStore } from "react";

import { readPreference, writePreference } from "@/app/preferences-storage";

export const TABLET_PANEL_KEY = "palemo-tablet-panel";

const listeners = new Set<() => void>();

export function readTabletPanel(): boolean {
  return readPreference(TABLET_PANEL_KEY) === "open";
}

export function setTabletPanel(open: boolean): void {
  writePreference(TABLET_PANEL_KEY, open ? "open" : "closed");
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === TABLET_PANEL_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useTabletPanel(): boolean {
  return useSyncExternalStore(subscribe, readTabletPanel, () => false);
}
