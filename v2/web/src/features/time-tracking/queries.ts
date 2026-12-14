// Active-timer query (J-S3): the ONE cached read of GET /me/time-entries/active, shared by the
// shell timer, the phone timer bar and the task control. Loaded in the shell's lazy timer chunk,
// so keep this module small (no list/infinite-query code here: see time-log-queries.ts).
import { useQuery, type QueryClient } from "@tanstack/react-query";

import {
  getGetMyActiveTimeEntryQueryKey,
  getGetMyActiveTimeEntryQueryOptions,
  getListMyTimeEntriesQueryKey,
} from "@/api/generated/endpoints/time-tracking/time-tracking";
import type { ActiveTimeEntry } from "@/api/generated/model/activeTimeEntry";
import type { TimeEntry } from "@/api/generated/model/timeEntry";

export const activeTimerKey = getGetMyActiveTimeEntryQueryKey();

/** Refetch while running so an auto-stop (12 h) or a stop on another device shows up. */
const RUNNING_REFETCH_MS = 5 * 60_000;

export function activeTimerQueryOptions() {
  return getGetMyActiveTimeEntryQueryOptions({
    query: {
      staleTime: 60_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      refetchInterval: (query) => (query.state.data?.entry ? RUNNING_REFETCH_MS : false),
    },
  });
}

export type ActiveTimer = {
  entry: TimeEntry | null;
  /** Server clock − client clock (ms), measured when the response arrived. */
  offsetMs: number;
  isPending: boolean;
};

/**
 * The caller's running timer. Elapsed time is server-relative: `offsetMs` comes from
 * `server_time` vs. the client time when the response was stored (`dataUpdatedAt`), so a wrong
 * device clock never changes the displayed duration.
 */
export function useActiveTimer(): ActiveTimer {
  const query = useQuery(activeTimerQueryOptions());
  const data = query.data;
  const serverMs = data ? Date.parse(data.server_time) : NaN;
  return {
    entry: data?.entry ?? null,
    offsetMs: Number.isFinite(serverMs) && query.dataUpdatedAt ? serverMs - query.dataUpdatedAt : 0,
    isPending: query.isPending,
  };
}

/** Optimistic/known state written into the cache (start/stop responses). */
export function setActiveEntry(
  queryClient: QueryClient,
  entry: TimeEntry | null,
  serverTime?: string,
) {
  queryClient.setQueryData<ActiveTimeEntry>(activeTimerKey, (prev) => ({
    entry,
    server_time: serverTime ?? prev?.server_time ?? new Date().toISOString(),
  }));
}

/** After start/stop (here or in another tab): reload the active timer and every time log. */
export function invalidateTimerQueries(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: activeTimerKey });
  // List keys are `[url, params?]`; the prefix (URL only) matches every filtered list.
  void queryClient.invalidateQueries({ queryKey: getListMyTimeEntriesQueryKey() });
}
