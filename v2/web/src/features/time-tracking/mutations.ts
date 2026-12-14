// Start/stop timer (J-S3). Each user action gets one Idempotency-Key, reused when that same action
// is retried after a failure and discarded after success. After every change: refresh the active
// timer and time logs here, and tell other tabs (BroadcastChannel, see sync.ts).
import { useLingui } from "@lingui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { createIdempotencyKey, isApiError, isProblem } from "@/api/client";
import { useStartTimer, useStopTimer } from "@/api/generated/endpoints/time-tracking/time-tracking";
import type { ActiveTimeEntry } from "@/api/generated/model/activeTimeEntry";
import type { TimeEntry } from "@/api/generated/model/timeEntry";
import { problemMessage } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";
import {
  activeTimerKey,
  invalidateTimerQueries,
  setActiveEntry,
} from "@/features/time-tracking/queries";
import {
  announceAutoStop,
  markEntryStopped,
  notifyTimerChanged,
} from "@/features/time-tracking/sync";

/**
 * True for a definitive answer to this request (4xx other than 429 and the retryable 409s): the
 * key is spent, a new attempt is a new action. Network errors, 5xx and timeouts keep the key so a
 * retry can be deduplicated by the server.
 */
function isFinalAnswer(error: unknown): boolean {
  if (!isApiError(error) || error.status < 400 || error.status >= 500) return false;
  return (
    error.status !== 429 &&
    error.code !== "idempotency_in_progress" &&
    error.code !== "lock_timeout"
  );
}

// `updatedAt`: when `previous` was stored. A rollback must restore it too, because the clock offset
// is `server_time − dataUpdatedAt` (queries.ts); a fresh timestamp would make the clock jump back.
type StopContext = { previous: ActiveTimeEntry | undefined; updatedAt: number | undefined };

/**
 * Stop the running timer. Optimistic: the timer disappears at once and comes back if the request
 * fails (error toast). 409 `timer_not_running` (already stopped elsewhere) just refetches quietly.
 * `stop()` reports errors itself; `stopAsync()` rejects so a caller can chain (switch timer).
 */
export function useStopActiveTimer() {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const key = useRef<string | null>(null);
  const mutation = useStopTimer<unknown, StopContext>({
    mutation: {
      onMutate: async () => {
        await queryClient.cancelQueries({ queryKey: activeTimerKey });
        const previous = queryClient.getQueryData<ActiveTimeEntry>(activeTimerKey);
        const updatedAt = queryClient.getQueryState(activeTimerKey)?.dataUpdatedAt;
        if (previous?.entry) markEntryStopped(previous.entry.id);
        setActiveEntry(queryClient, null);
        return { previous, updatedAt };
      },
      onSuccess: (entry) => {
        key.current = null;
        if (entry.auto_closed) announceAutoStop(entry.id);
        notifyTimerChanged();
      },
      onError: (error, _vars, context) => {
        if (isFinalAnswer(error)) key.current = null;
        if (isProblem(error, "timer_not_running")) {
          notifyTimerChanged();
          return;
        }
        if (context?.previous) {
          queryClient.setQueryData(activeTimerKey, context.previous, {
            ...(context.updatedAt ? { updatedAt: context.updatedAt } : {}),
          });
        }
      },
      onSettled: () => invalidateTimerQueries(queryClient),
    },
  });

  const stopAsync = async (): Promise<TimeEntry | null> => {
    key.current ??= createIdempotencyKey();
    try {
      return await mutation.mutateAsync({ headers: { "Idempotency-Key": key.current } });
    } catch (error) {
      if (isProblem(error, "timer_not_running")) return null;
      throw error;
    }
  };
  const stop = () => {
    if (mutation.isPending) return;
    stopAsync().catch((error: unknown) => {
      toast.add({ type: "error", title: i18n._(problemMessage(error)) });
    });
  };
  return { stop, stopAsync, isPending: mutation.isPending };
}

/** Start the timer on one task. Rejects with the ApiError (403/409 handled by the caller). */
export function useStartTaskTimer(taskId: string) {
  const queryClient = useQueryClient();
  const key = useRef<string | null>(null);
  const mutation = useStartTimer({
    mutation: {
      onSuccess: (entry) => {
        key.current = null;
        // started_at is the server clock at start: a close offset until the refetch lands.
        setActiveEntry(queryClient, entry, entry.started_at);
        notifyTimerChanged();
      },
      onError: (error) => {
        if (isFinalAnswer(error)) key.current = null;
      },
      onSettled: () => invalidateTimerQueries(queryClient),
    },
  });
  const startAsync = async (): Promise<TimeEntry> => {
    key.current ??= createIdempotencyKey();
    return mutation.mutateAsync({
      data: { task_id: taskId },
      headers: { "Idempotency-Key": key.current },
    });
  };
  return { startAsync, isPending: mutation.isPending };
}
