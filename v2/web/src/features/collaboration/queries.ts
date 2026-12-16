import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import {
  getGetMyUnreadNotificationCountQueryKey,
  getListMyNotificationsQueryKey,
  listMyNotifications,
  markAllMyNotificationsRead,
  markMyNotificationsRead,
} from "@/api/generated/endpoints/me/me";
import type { NotificationFilterParameter } from "@/api/generated/model/notificationFilterParameter";
import { nextCursorParam } from "@/shared/data-table/load-more";

const INBOX_PAGE_SIZE = 30;

export function useInbox(filter: NotificationFilterParameter) {
  const params = { filter, limit: INBOX_PAGE_SIZE };
  return useInfiniteQuery({
    queryKey: [...getListMyNotificationsQueryKey(params), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listMyNotifications({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
  });
}

function useInboxInvalidation() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getListMyNotificationsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetMyUnreadNotificationCountQueryKey() }),
    ]);
}

export function useMarkSubjectsRead() {
  const invalidate = useInboxInvalidation();
  return useMutation({
    mutationFn: (subjectIds: string[]) => markMyNotificationsRead({ subject_ids: subjectIds }),
    onSettled: invalidate,
  });
}

export function useMarkAllRead() {
  const invalidate = useInboxInvalidation();
  return useMutation({
    mutationFn: () => markAllMyNotificationsRead(),
    onSettled: invalidate,
  });
}
