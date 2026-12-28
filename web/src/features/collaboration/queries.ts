import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";

import {
  archiveMyNotifications,
  bulkMyNotifications,
  getGetMyUnreadNotificationCountQueryKey,
  getListMyNotificationsQueryKey,
  getListMySnoozesQueryKey,
  listMyNotifications,
  markMyNotificationsRead,
  markMyNotificationsUnread,
  unarchiveMyNotifications,
  undoMyNotifications,
  unfollowArchiveMyNotifications,
  useListMyNotifications,
} from "@/api/generated/endpoints/me/me";
import { getListTasksQueryKey } from "@/api/generated/endpoints/tasks/tasks";
import type { NotificationBulkAction } from "@/api/generated/model/notificationBulkAction";
import type { NotificationFilterParameter } from "@/api/generated/model/notificationFilterParameter";
import type { NotificationState } from "@/api/generated/model/notificationState";
import { useActiveDivisionId } from "@/app/active-division";
import {
  inboxCacheUpdate,
  listStateOf,
  type CachedList,
  type InboxSubjectAction,
} from "@/features/collaboration/inbox-model";
import {
  withoutSnoozedTasks,
  type CachedSnoozes,
} from "@/features/collaboration/snooze/snooze-model";
import { nextCursorParam } from "@/shared/data-table/load-more";

const INBOX_PAGE_SIZE = 30;
export const INBOX_PANEL_ROWS = 5;
const INBOX_PANEL_STALE_MS = 60_000;

export function useInbox(
  state: NotificationState,
  filter: NotificationFilterParameter,
  enabled = true,
) {
  const divisionId = useActiveDivisionId() ?? "";
  const params = { division_id: divisionId, state, filter, limit: INBOX_PAGE_SIZE };
  return useInfiniteQuery({
    enabled: enabled && Boolean(divisionId),
    queryKey: [...getListMyNotificationsQueryKey(params), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listMyNotifications({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
  });
}

export function useInboxPreview(enabled: boolean) {
  const divisionId = useActiveDivisionId() ?? "";
  return useListMyNotifications(
    { division_id: divisionId, limit: INBOX_PANEL_ROWS },
    { query: { enabled: enabled && Boolean(divisionId), staleTime: INBOX_PANEL_STALE_MS } },
  );
}

function useInboxInvalidation() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getListMyNotificationsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetMyUnreadNotificationCountQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListMySnoozesQueryKey() }),
    ]);
}

const isFollowersKey = (key: readonly unknown[]) =>
  typeof key[0] === "string" &&
  key[0].startsWith("/api/v1/tasks/") &&
  key[0].endsWith("/followers");

function useFollowInvalidation() {
  const queryClient = useQueryClient();
  const invalidateInbox = useInboxInvalidation();
  return () =>
    Promise.all([
      invalidateInbox(),
      queryClient.invalidateQueries({ predicate: (query) => isFollowersKey(query.queryKey) }),
      queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() }),
    ]);
}

type Snapshot = [QueryKey, unknown][];
type ListUpdate = ReturnType<typeof inboxCacheUpdate>;

function useOptimisticInbox() {
  const queryClient = useQueryClient();
  const invalidate = useInboxInvalidation();
  const listKey = getListMyNotificationsQueryKey();
  const snoozesKey = getListMySnoozesQueryKey();
  return {
    apply: async (
      update: ListUpdate,
      endsSnooze: ReadonlySet<string> | null,
    ): Promise<Snapshot> => {
      await queryClient.cancelQueries({ queryKey: listKey });
      const snapshot = queryClient.getQueriesData({ queryKey: listKey });
      for (const [key, data] of snapshot)
        queryClient.setQueryData(key, update(data as CachedList, listStateOf(key)));
      if (!endsSnooze) return snapshot;
      await queryClient.cancelQueries({ queryKey: snoozesKey });
      const snoozes = queryClient.getQueriesData({ queryKey: snoozesKey });
      for (const [key, data] of snoozes)
        queryClient.setQueryData(key, withoutSnoozedTasks(data as CachedSnoozes, endsSnooze));
      return [...snapshot, ...snoozes];
    },
    restore: (snapshot: Snapshot | undefined) => {
      snapshot?.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    invalidate,
  };
}

function useSubjectMutation(
  send: (subjectIds: string[], divisionId: string) => Promise<unknown>,
  action: InboxSubjectAction,
) {
  const divisionId = useActiveDivisionId() ?? "";
  const cache = useOptimisticInbox();
  return useMutation({
    mutationFn: (subjectIds: string[]) => send(subjectIds, divisionId),
    onMutate: (subjectIds) => {
      const ids = new Set(subjectIds);
      const endsSnooze = action === "archive" ? ids : null;
      return cache.apply(inboxCacheUpdate(action, ids), endsSnooze);
    },
    onError: (_error, _subjectIds, snapshot) => cache.restore(snapshot),
    onSettled: cache.invalidate,
  });
}

export function useMarkSubjectsRead() {
  return useSubjectMutation(
    (subjectIds) => markMyNotificationsRead({ subject_ids: subjectIds }),
    "read",
  );
}

export function useMarkSubjectsUnread() {
  return useSubjectMutation(
    (subjectIds, divisionId) =>
      markMyNotificationsUnread({ subject_ids: subjectIds }, { division_id: divisionId }),
    "unread",
  );
}

export function useArchiveSubjects() {
  return useSubjectMutation(
    (subjectIds, divisionId) =>
      archiveMyNotifications({ subject_ids: subjectIds }, { division_id: divisionId }),
    "archive",
  );
}

export function useUnarchiveSubjects() {
  return useSubjectMutation(
    (subjectIds, divisionId) =>
      unarchiveMyNotifications({ subject_ids: subjectIds }, { division_id: divisionId }),
    "unarchive",
  );
}

export function useInboxBulk() {
  const divisionId = useActiveDivisionId() ?? "";
  const invalidate = useInboxInvalidation();
  return useMutation({
    mutationFn: ({ action, key }: { action: NotificationBulkAction; key: string }) =>
      bulkMyNotifications({ action }, { division_id: divisionId }, { "Idempotency-Key": key }),
    onSettled: invalidate,
  });
}

export function useUnfollowArchive() {
  const divisionId = useActiveDivisionId() ?? "";
  const cache = useOptimisticInbox();
  const invalidateFollows = useFollowInvalidation();
  return useMutation({
    mutationFn: ({
      subjectId,
      includeSubtasks,
      key,
    }: {
      subjectId: string;
      includeSubtasks: boolean;
      key: string;
    }) =>
      unfollowArchiveMyNotifications(
        { subject_id: subjectId, include_subtasks: includeSubtasks },
        { division_id: divisionId },
        { "Idempotency-Key": key },
      ),
    onMutate: ({ subjectId }) => {
      const ids = new Set([subjectId]);
      return cache.apply(inboxCacheUpdate("archive", ids), ids);
    },
    onError: (_error, _variables, snapshot) => cache.restore(snapshot),
    onSettled: invalidateFollows,
  });
}

export function useUndoInbox() {
  const divisionId = useActiveDivisionId() ?? "";
  const invalidateInbox = useInboxInvalidation();
  const invalidateFollows = useFollowInvalidation();
  return useMutation({
    mutationFn: ({ token }: { token: string; restoresFollow: boolean }) =>
      undoMyNotifications({ undo_token: token }, { division_id: divisionId }),
    onSettled: (_data, _error, { restoresFollow }) =>
      restoresFollow ? invalidateFollows() : invalidateInbox(),
  });
}
