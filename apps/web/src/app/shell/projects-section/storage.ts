import { useMemo, useSyncExternalStore } from "react";

import { readPreference, writePreference } from "@/app/preferences-storage";
import { parseProjectOrder, serializeProjectOrder } from "@/app/shell/projects-section/model";
import type { WorkSectionScope } from "@/app/shell/section-storage";

export function projectPanelKey(scope: WorkSectionScope): string {
  return `palemo-work-projects:${scope.userId}:${scope.divisionId}`;
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useProjectOrder(scope: WorkSectionScope): readonly string[] {
  const raw = useSyncExternalStore(
    subscribe,
    () => readPreference(projectPanelKey(scope)),
    () => null,
  );
  return useMemo(() => parseProjectOrder(raw), [raw]);
}

export function setProjectOrder(scope: WorkSectionScope, order: readonly string[]): void {
  writePreference(projectPanelKey(scope), serializeProjectOrder(order));
  listeners.forEach((listener) => listener());
}
