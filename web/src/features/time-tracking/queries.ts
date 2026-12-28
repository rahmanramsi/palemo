import { useQuery, type QueryClient } from "@tanstack/react-query";

import {
  getGetMyActiveTimeEntryQueryKey,
  getGetMyActiveTimeEntryQueryOptions,
  getListMyTimeEntriesQueryKey,
} from "@/api/generated/endpoints/time-tracking/time-tracking";
import type { ActiveTimeEntry } from "@/api/generated/model/activeTimeEntry";
import type { TimeEntry } from "@/api/generated/model/timeEntry";

export const activeTimerKey = getGetMyActiveTimeEntryQueryKey();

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
  offsetMs: number;
  isPending: boolean;
};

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

export function invalidateTimerQueries(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: activeTimerKey });
  void queryClient.invalidateQueries({ queryKey: getListMyTimeEntriesQueryKey() });
}
