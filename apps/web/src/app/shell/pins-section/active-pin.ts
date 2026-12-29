import { useEffect, useSyncExternalStore } from "react";

import { activePinOf, type OpenPin, type ProjectClick } from "@/app/shell/pins-section/model";

let openPin: OpenPin | null = null;
let projectClick: ProjectClick | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function rememberProjectClick(
  click: ProjectClick,
  event: { ctrlKey: boolean; metaKey: boolean; button: number },
): void {
  if (event.ctrlKey || event.metaKey || event.button !== 0) return;
  projectClick = click;
  notify();
}

export function usePublishOpenPin(pin: OpenPin | null): void {
  const pinId = pin?.pinId;
  const projectId = pin?.projectId ?? null;
  useEffect(() => {
    if (!pinId) return;
    openPin = { pinId, projectId };
    notify();
    return () => {
      openPin = null;
      notify();
    };
  }, [pinId, projectId]);
}

export function useActivePinId(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => activePinOf(openPin, projectClick),
    () => null,
  );
}
