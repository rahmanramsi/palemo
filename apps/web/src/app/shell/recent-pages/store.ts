import { useMemo, useSyncExternalStore } from "react";

import { readPreference, writePreference } from "@/app/preferences-storage";
import {
  parseRecentPages,
  withoutRecentPage,
  withRecentPage,
  type RecentPage,
} from "@/app/shell/recent-pages/model";

const PREFIX = "palemo-recent-pages:";
const NO_DIVISION = "none";

export interface RecentPagesScope {
  tenantId: string;
  userId: string;
  divisionId: string | null;
}

const ownerPrefix = (scope: Pick<RecentPagesScope, "tenantId" | "userId">) =>
  `${PREFIX}${scope.tenantId}:${scope.userId}:`;

export function recentPagesKey(scope: RecentPagesScope): string {
  return `${ownerPrefix(scope)}${scope.divisionId ?? NO_DIVISION}`;
}

const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function update(scope: RecentPagesScope, change: (pages: RecentPage[]) => RecentPage[]): void {
  const key = recentPagesKey(scope);
  writePreference(key, JSON.stringify(change(parseRecentPages(readPreference(key)))));
  notify();
}

export function rememberRecentPage(scope: RecentPagesScope, page: RecentPage): void {
  update(scope, (pages) => withRecentPage(pages, page, scope.divisionId));
}

export function forgetRecentPages(scope: RecentPagesScope, identities: readonly string[]): void {
  update(scope, (pages) =>
    identities.reduce(
      (rest, identity) => withoutRecentPage(rest, identity, scope.divisionId),
      pages,
    ),
  );
}

function clearKeys(matches: (key: string) => boolean): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(PREFIX) && matches(key)) window.localStorage.removeItem(key);
    }
  } catch {}
  notify();
}

export function clearRecentPages(): void {
  clearKeys(() => true);
}

export function clearRecentPagesOfOthers(
  owner: Pick<RecentPagesScope, "tenantId" | "userId">,
): void {
  const own = ownerPrefix(owner);
  clearKeys((key) => !key.startsWith(own));
}

export function useRecentPages(scope: RecentPagesScope): RecentPage[] {
  const raw = useSyncExternalStore(
    subscribe,
    () => readPreference(recentPagesKey(scope)),
    () => null,
  );
  return useMemo(() => parseRecentPages(raw), [raw]);
}
