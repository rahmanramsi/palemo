import { useSyncExternalStore } from "react";

import { readPreference, writePreference } from "@/app/preferences-storage";

export type WorkSectionId = "tasks" | "pinned" | "documents" | "projects" | "recents";

export interface WorkSectionScope {
  userId: string;
  divisionId: string;
}

export function workSectionKey(scope: WorkSectionScope, section: WorkSectionId): string {
  return `palemo-work-section:${scope.userId}:${scope.divisionId}:${section}`;
}

const listeners = new Set<() => void>();

export function setWorkSectionCollapsed(
  scope: WorkSectionScope,
  section: WorkSectionId,
  collapsed: boolean,
): void {
  writePreference(workSectionKey(scope, section), collapsed ? "collapsed" : "expanded");
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useWorkSectionCollapsed(
  scope: WorkSectionScope | null,
  section: WorkSectionId,
): boolean {
  const key = scope ? workSectionKey(scope, section) : null;
  return useSyncExternalStore(
    subscribe,
    () => key !== null && readPreference(key) === "collapsed",
    () => false,
  );
}
