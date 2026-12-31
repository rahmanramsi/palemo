import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";

import { createIdempotencyKey } from "@/api/client";
import {
  deleteMySnooze,
  getGetMySnoozeQueryKey,
  getGetMyUnreadNotificationCountQueryKey,
  getListMyNotificationsQueryKey,
  getListMySnoozesQueryKey,
  listMySnoozes,
  returnMySnooze,
  snoozeMyTask,
  useGetMySnooze,
} from "@/api/generated/endpoints/me/me";
import type { SnoozeInput } from "@/api/generated/model/snoozeInput";
import type { SnoozeResult } from "@/api/generated/model/snoozeResult";
import type { TaskSnoozeState } from "@/api/generated/model/taskSnoozeState";
import { useActiveDivisionId } from "@/app/active-division";
import {
  listStateOf,
  withoutSubjects,
  type CachedList,
} from "@/features/collaboration/inbox-model";
import {
  withoutSnoozedTasks,
  type CachedSnoozes,
} from "@/features/collaboration/snooze/snooze-model";
import { nextCursorParam } from "@/shared/data-table/load-more";

const SNOOZE_PAGE_SIZE = 30;

export function useSnoozes(enabled = true) {
  const divisionId = useActiveDivisionId() ?? "";
  const params = { division_id: divisionId, limit: SNOOZE_PAGE_SIZE };
  return useInfiniteQuery({
    enabled: enabled && Boolean(divisionId),
    queryKey: [...getListMySnoozesQueryKey(params), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listMySnoozes({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
  });
}

export function useTaskSnooze(taskId: string, enabled = true) {
  const divisionId = useActiveDivisionId() ?? "";
  return useGetMySnooze(
    taskId,
    { division_id: divisionId },
    { query: { enabled: enabled && Boolean(divisionId) && Boolean(taskId) } },
  );
}

type Snapshot = [QueryKey, unknown][];

function useSnoozeCache() {
  const queryClient = useQueryClient();
  const notificationsKey = getListMyNotificationsQueryKey();
  const snoozesKey = getListMySnoozesQueryKey();
  const save = async (key: QueryKey): Promise<Snapshot> => {
    await queryClient.cancelQueries({ queryKey: key });
    return queryClient.getQueriesData({ queryKey: key });
  };
  return {
    leaveInbox: async (taskId: string): Promise<Snapshot> => {
      const snapshot = await save(notificationsKey);
      const ids = new Set([taskId]);
      for (const [key, data] of snapshot)
        if (listStateOf(key) === "active")
          queryClient.setQueryData(key, withoutSubjects(data as CachedList, ids));
      return snapshot;
    },
    leaveSnoozed: async (taskId: string): Promise<Snapshot> => {
      const snapshot = await save(snoozesKey);
      const ids = new Set([taskId]);
      for (const [key, data] of snapshot)
        queryClient.setQueryData(key, withoutSnoozedTasks(data as CachedSnoozes, ids));
      return snapshot;
    },
    setTaskState: (taskId: string, divisionId: string, state: TaskSnoozeState) => {
      queryClient.setQueryData(getGetMySnoozeQueryKey(taskId, { division_id: divisionId }), state);
    },
    restore: (snapshot: Snapshot | undefined) => {
      snapshot?.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    invalidate: (taskId: string) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: notificationsKey }),
        queryClient.invalidateQueries({ queryKey: getGetMyUnreadNotificationCountQueryKey() }),
        queryClient.invalidateQueries({ queryKey: snoozesKey }),
        queryClient.invalidateQueries({ queryKey: getGetMySnoozeQueryKey(taskId) }),
      ]),
  };
}

export type SnoozeVariables = { taskId: string; input: SnoozeInput; key: string };
export type EndSnoozeVariables = { taskId: string; key: string };

export function snoozeVariables(taskId: string, input: SnoozeInput): SnoozeVariables {
  return { taskId, input, key: createIdempotencyKey() };
}

export function endSnoozeVariables(taskId: string): EndSnoozeVariables {
  return { taskId, key: createIdempotencyKey() };
}

export function useSnoozeTask() {
  const divisionId = useActiveDivisionId() ?? "";
  const cache = useSnoozeCache();
  return useMutation({
    mutationFn: ({ taskId, input, key }: SnoozeVariables): Promise<SnoozeResult> =>
      snoozeMyTask(taskId, input, { division_id: divisionId }, { "Idempotency-Key": key }),
    onMutate: ({ taskId }) => cache.leaveInbox(taskId),
    onError: (_error, _variables, snapshot) => cache.restore(snapshot),
    onSuccess: (result, { taskId }) =>
      cache.setTaskState(taskId, divisionId, { snooze: result.snooze }),
    onSettled: (_data, _error, { taskId }) => cache.invalidate(taskId),
  });
}

function useEndSnooze(
  send: (variables: EndSnoozeVariables, divisionId: string) => Promise<unknown>,
) {
  const divisionId = useActiveDivisionId() ?? "";
  const cache = useSnoozeCache();
  return useMutation({
    mutationFn: (variables: EndSnoozeVariables) => send(variables, divisionId),
    onMutate: ({ taskId }) => cache.leaveSnoozed(taskId),
    onError: (_error, _variables, snapshot) => cache.restore(snapshot),
    onSuccess: (_data, { taskId }) => cache.setTaskState(taskId, divisionId, { snooze: null }),
    onSettled: (_data, _error, { taskId }) => cache.invalidate(taskId),
  });
}

export function useReturnSnooze() {
  return useEndSnooze(({ taskId, key }, divisionId) =>
    returnMySnooze(taskId, { division_id: divisionId }, { "Idempotency-Key": key }),
  );
}

export function useCancelSnooze() {
  return useEndSnooze(({ taskId }, divisionId) =>
    deleteMySnooze(taskId, { division_id: divisionId }),
  );
}

export function useUndoNewSnooze() {
  return useEndSnooze(({ taskId }, divisionId) =>
    deleteMySnooze(taskId, { division_id: divisionId, undo: true }),
  );
}
