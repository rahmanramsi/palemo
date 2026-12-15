import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { hashKey, type QueryClient } from "@tanstack/react-query";

import { listMyTimeEntries } from "@/api/generated/endpoints/time-tracking/time-tracking";
import type { ActiveTimeEntry } from "@/api/generated/model/activeTimeEntry";
import { toast } from "@/components/ui/toast-manager";
import { activeTimerKey, invalidateTimerQueries } from "@/features/time-tracking/queries";

const CHANNEL = "palemo-timer";
const RECENT_ENTRIES_CHECKED_FOR_AUTO_STOP = 5;
type TimerMessage = { type: "timer-changed" };

let channel: BroadcastChannel | null = null;
let unsubscribeCache: (() => void) | null = null;
let mountedTimerDisplays = 0;
let lastEntryId: string | null = null;
const entryIdsStoppedHereOrAnnounced = new Set<string>();
const announced = new Set<string>();

const autoStopMessage = msg`Your timer stopped automatically after 12 hours.`;

export function notifyTimerChanged() {
  try {
    channel?.postMessage({ type: "timer-changed" } satisfies TimerMessage);
  } catch {}
}

export function markEntryStopped(entryId: string) {
  entryIdsStoppedHereOrAnnounced.add(entryId);
}

export function announceAutoStop(entryId: string) {
  entryIdsStoppedHereOrAnnounced.add(entryId);
  if (announced.has(entryId)) return;
  announced.add(entryId);
  toast.add({ id: `timer-auto-stop-${entryId}`, type: "info", title: i18n._(autoStopMessage) });
}

async function checkAutoStopped(entryId: string) {
  try {
    const page = await listMyTimeEntries({ limit: RECENT_ENTRIES_CHECKED_FOR_AUTO_STOP });
    const entry = page.items.find((e) => e.id === entryId);
    if (entry?.auto_closed) announceAutoStop(entryId);
  } catch {}
}

export function ensureTimerSync(queryClient: QueryClient): () => void {
  if (mountedTimerDisplays++ === 0) install(queryClient);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--mountedTimerDisplays === 0) teardown();
  };
}

function teardown() {
  channel?.close();
  channel = null;
  unsubscribeCache?.();
  unsubscribeCache = null;
  lastEntryId = null;
}

function install(queryClient: QueryClient) {
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data as Partial<TimerMessage> | null;
      if (data?.type === "timer-changed") invalidateTimerQueries(queryClient);
    };
  }
  const current = queryClient.getQueryData<ActiveTimeEntry>(activeTimerKey);
  lastEntryId = current?.entry?.id ?? null;
  const activeHash = hashKey(activeTimerKey);
  unsubscribeCache = queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    if (event.query.queryHash !== activeHash) return;
    const entry = (event.query.state.data as ActiveTimeEntry | undefined)?.entry ?? null;
    const previous = lastEntryId;
    lastEntryId = entry?.id ?? null;
    if (previous && previous !== lastEntryId && !entryIdsStoppedHereOrAnnounced.has(previous)) {
      entryIdsStoppedHereOrAnnounced.add(previous);
      void checkAutoStopped(previous);
    }
  });
}
