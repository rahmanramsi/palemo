// Cross-tab sync and the 12-hour auto-stop notice (J-S3). Installed by the shell timer displays
// while the app shell is mounted (ref-counted: ShellTimer and TimerBar both use it); torn down when
// the last one unmounts (sign-out → /login), so the channel is closed and no entry id carries over
// to the next signed-in user.
// - BroadcastChannel "palemo-timer": after a start/stop in this tab, other tabs refetch. The
//   message is only an event type (no ids, no user data). Without BroadcastChannel, other tabs
//   catch up on focus/visibility (refetchOnWindowFocus) and reconnect.
// - Auto-stop: when the active entry disappears without a stop from this tab, the latest entries
//   are checked; if that entry was closed by the server after 12 h a one-time toast tells the user.
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { hashKey, type QueryClient } from "@tanstack/react-query";

import { listMyTimeEntries } from "@/api/generated/endpoints/time-tracking/time-tracking";
import type { ActiveTimeEntry } from "@/api/generated/model/activeTimeEntry";
import { toast } from "@/components/ui/toast-manager";
import { activeTimerKey, invalidateTimerQueries } from "@/features/time-tracking/queries";

const CHANNEL = "palemo-timer";
type TimerMessage = { type: "timer-changed" };

let channel: BroadcastChannel | null = null;
let unsubscribeCache: (() => void) | null = null;
let users = 0;
let lastEntryId: string | null = null;
/** Entries whose disappearance is explained (stopped here) or already announced. */
const handled = new Set<string>();
const announced = new Set<string>();

const autoStopMessage = msg`Your timer stopped automatically after 12 hours.`;

/** Tell other tabs that the timer changed (call after a successful start/stop). */
export function notifyTimerChanged() {
  try {
    channel?.postMessage({ type: "timer-changed" } satisfies TimerMessage);
  } catch {
    // Channel closed (page unloading): other tabs still refetch on focus.
  }
}

/** This tab stopped `entryId`: don't treat its disappearance as an auto-stop. */
export function markEntryStopped(entryId: string) {
  handled.add(entryId);
}

/** Show the auto-stop notice once per entry. */
export function announceAutoStop(entryId: string) {
  handled.add(entryId);
  if (announced.has(entryId)) return;
  announced.add(entryId);
  toast.add({ id: `timer-auto-stop-${entryId}`, type: "info", title: i18n._(autoStopMessage) });
}

async function checkAutoStopped(entryId: string) {
  try {
    const page = await listMyTimeEntries({ limit: 5 });
    const entry = page.items.find((e) => e.id === entryId);
    if (entry?.auto_closed) announceAutoStop(entryId);
  } catch {
    // Best effort: the time log still shows the "stopped automatically" flag.
  }
}

/**
 * Wires the channel and the auto-stop watcher to `queryClient` (once, however many callers).
 * Returns the caller's release function: use it as the `useEffect` cleanup.
 */
export function ensureTimerSync(queryClient: QueryClient): () => void {
  if (users++ === 0) install(queryClient);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--users === 0) teardown();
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
    if (previous && previous !== lastEntryId && !handled.has(previous)) {
      handled.add(previous);
      void checkAutoStopped(previous);
    }
  });
}
