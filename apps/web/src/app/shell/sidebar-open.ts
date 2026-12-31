import { useSyncExternalStore } from "react";

import { readPreference, storageKeys, writePreference } from "@/app/preferences-storage";
import { useMediaQuery } from "@/shared/overlays/use-media-query";

export const DESKTOP_QUERY = "(min-width: 64rem)";

const listeners = new Set<() => void>();

export function sidebarOpenFrom(stored: string | null, desktop: boolean): boolean {
  if (stored === "open") return true;
  if (stored === "closed") return false;
  return desktop;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKeys.sidebar || event.key === storageKeys.sidebarTablet) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSidebarOpen(): [boolean, (open: boolean) => void] {
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const key = desktop ? storageKeys.sidebar : storageKeys.sidebarTablet;
  const open = useSyncExternalStore(
    subscribe,
    () => sidebarOpenFrom(readPreference(key), desktop),
    () => desktop,
  );
  const setOpen = (next: boolean) => {
    writePreference(key, next ? "open" : "closed");
    listeners.forEach((listener) => listener());
  };
  return [open, setOpen];
}
