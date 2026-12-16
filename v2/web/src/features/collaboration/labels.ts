import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import {
  AlarmClockIcon,
  AtSignIcon,
  CalendarClockIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  MessageSquareIcon,
  MessageSquareWarningIcon,
  PaperclipIcon,
  RotateCcwIcon,
  SquareArrowRightIcon,
  UserCheckIcon,
  UserPlusIcon,
  type LucideIcon,
} from "lucide-react";

import type { NotificationKind } from "@/api/generated/model/notificationKind";

export const notificationLabels: Record<NotificationKind, MessageDescriptor> = {
  task_assigned: msg`Added as PIC`,
  reviewer_assigned: msg`Added as reviewer`,
  mentioned: msg`Mentioned you`,
  comment_added: msg`New comment`,
  attachment_added: msg`New attachment`,
  review_requested: msg`Review requested`,
  review_approved: msg`Review: Approved`,
  review_revision_requested: msg`Review: Revision requested`,
  review_rejected: msg`Review: Rejected`,
  due_tomorrow: msg`Due tomorrow`,
  due_today: msg`Due today`,
  task_status_changed: msg`Status changed`,
  kpi_feedback: msg`KPI feedback`,
  team_digest: msg`Team digest`,
};

export const notificationIcons: Record<NotificationKind, LucideIcon> = {
  task_assigned: UserPlusIcon,
  reviewer_assigned: UserCheckIcon,
  mentioned: AtSignIcon,
  comment_added: MessageSquareIcon,
  attachment_added: PaperclipIcon,
  review_requested: ClipboardCheckIcon,
  review_approved: CircleCheckIcon,
  review_revision_requested: RotateCcwIcon,
  review_rejected: CircleXIcon,
  due_tomorrow: CalendarClockIcon,
  due_today: AlarmClockIcon,
  task_status_changed: SquareArrowRightIcon,
  kpi_feedback: MessageSquareWarningIcon,
  team_digest: ClipboardListIcon,
};

export const UNREAD_DISPLAY_MAX = 99;

export function unreadBadgeText(count: number, capped: boolean): string {
  return capped || count > UNREAD_DISPLAY_MAX ? `${UNREAD_DISPLAY_MAX}+` : String(count);
}
