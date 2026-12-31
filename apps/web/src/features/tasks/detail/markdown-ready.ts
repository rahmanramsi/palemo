import { useSyncExternalStore } from "react";

let ready = false;
const listeners = new Set<() => void>();

const settle = () => {
  ready = true;
  listeners.forEach((listener) => listener());
};
void import("@/shared/lib/safe-markdown").then(settle, settle);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMarkdownReady(): boolean {
  return useSyncExternalStore(subscribe, () => ready);
}
