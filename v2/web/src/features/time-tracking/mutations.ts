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

function isDefinitiveAnswerThatSpendsKey(error: unknown): boolean {
  if (!isApiError(error) || error.status < 400 || error.status >= 500) return false;
  return (
    error.status !== 429 &&
    error.code !== "idempotency_in_progress" &&
    error.code !== "lock_timeout"
  );
}

type StopContext = {
  previous: ActiveTimeEntry | undefined;
  previousUpdatedAtKeepsClockOffset: number | undefined;
};

export function useStopActiveTimer() {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const key = useRef<string | null>(null);
  const mutation = useStopTimer<unknown, StopContext>({
    mutation: {
      onMutate: async () => {
        await queryClient.cancelQueries({ queryKey: activeTimerKey });
        const previous = queryClient.getQueryData<ActiveTimeEntry>(activeTimerKey);
        const previousUpdatedAtKeepsClockOffset =
          queryClient.getQueryState(activeTimerKey)?.dataUpdatedAt;
        if (previous?.entry) markEntryStopped(previous.entry.id);
        setActiveEntry(queryClient, null);
        return { previous, previousUpdatedAtKeepsClockOffset };
      },
      onSuccess: (entry) => {
        key.current = null;
        if (entry.auto_closed) announceAutoStop(entry.id);
        notifyTimerChanged();
      },
      onError: (error, _vars, context) => {
        if (isDefinitiveAnswerThatSpendsKey(error)) key.current = null;
        if (isProblem(error, "timer_not_running")) {
          notifyTimerChanged();
          return;
        }
        if (context?.previous) {
          queryClient.setQueryData(activeTimerKey, context.previous, {
            ...(context.previousUpdatedAtKeepsClockOffset
              ? { updatedAt: context.previousUpdatedAtKeepsClockOffset }
              : {}),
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

export function useStartTaskTimer(taskId: string) {
  const queryClient = useQueryClient();
  const key = useRef<string | null>(null);
  const mutation = useStartTimer({
    mutation: {
      onSuccess: (entry) => {
        key.current = null;
        setActiveEntry(queryClient, entry, entry.started_at);
        notifyTimerChanged();
      },
      onError: (error) => {
        if (isDefinitiveAnswerThatSpendsKey(error)) key.current = null;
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
