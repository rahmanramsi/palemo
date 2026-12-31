import { useSyncExternalStore } from "react";

import { readPreference, writePreference } from "@/app/preferences-storage";

const STORAGE_KEY = "palemo-knowledge-wide";
const MOST_DOCUMENTS = 200;

const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

const wideDocuments = () => (readPreference(STORAGE_KEY) ?? "").split(" ").filter(Boolean);

export function withWide(ids: readonly string[], id: string, wide: boolean): string[] {
  const others = ids.filter((one) => one !== id);
  return wide ? [id, ...others].slice(0, MOST_DOCUMENTS) : others;
}

export function useWideView(id: string): [boolean, (wide: boolean) => void] {
  const wide = useSyncExternalStore(subscribe, () => wideDocuments().includes(id));
  return [
    wide,
    (next) => {
      writePreference(STORAGE_KEY, withWide(wideDocuments(), id, next).join(" "));
      for (const listener of listeners) listener();
    },
  ];
}
