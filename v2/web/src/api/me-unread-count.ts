import { apiFetch } from "@/api/client";
import type { GetMyUnreadNotificationCountParams } from "@/api/generated/model/getMyUnreadNotificationCountParams";
import type { NotificationUnreadCount } from "@/api/generated/model/notificationUnreadCount";

const unreadCountUrl = "/api/v1/me/notifications/unread-count";

export const unreadCountQueryKey = (params: GetMyUnreadNotificationCountParams) =>
  [unreadCountUrl, params] as const;

export function unreadCountRequestUrl(params: GetMyUnreadNotificationCountParams): string {
  return `${unreadCountUrl}?${new URLSearchParams({ division_id: params.division_id })}`;
}

export function getUnreadCount(
  params: GetMyUnreadNotificationCountParams,
  signal?: AbortSignal,
): Promise<NotificationUnreadCount> {
  return apiFetch<NotificationUnreadCount>(unreadCountRequestUrl(params), {
    method: "GET",
    ...(signal ? { signal } : {}),
  });
}
