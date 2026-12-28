import { useSyncExternalStore } from "react";

import { readPreference, writePreference } from "@/app/preferences-storage";
import {
  defaultInboxTab,
  inboxTabKey,
  parseInboxTab,
  type InboxTab,
} from "@/features/collaboration/inbox-model";

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useInboxTab(
  userId: string,
  divisionId: string,
): [InboxTab, (tab: InboxTab) => void] {
  const key = inboxTabKey(userId, divisionId);
  const tab = useSyncExternalStore(
    subscribe,
    () => parseInboxTab(readPreference(key)),
    () => defaultInboxTab,
  );
  const setTab = (next: InboxTab) => {
    writePreference(key, next);
    listeners.forEach((listener) => listener());
  };
  return [tab, setTab];
}
