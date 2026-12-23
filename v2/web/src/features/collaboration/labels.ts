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
  BellRingIcon,
  MessageSquareIcon,
  MessageSquareWarningIcon,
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
  review_requested: msg`Review requested`,
  review_approved: msg`Review: Approved`,
  review_revision_requested: msg`Review: Revision requested`,
  review_rejected: msg`Review: Rejected`,
  due_tomorrow: msg`Due tomorrow`,
  due_today: msg`Due today`,
  task_status_changed: msg`Status changed`,
  kpi_feedback: msg`KPI feedback`,
  team_digest: msg`Team digest`,
  snooze_reminder: msg`Reminder`,
};

export const notificationIcons: Record<NotificationKind, LucideIcon> = {
  task_assigned: UserPlusIcon,
  reviewer_assigned: UserCheckIcon,
  mentioned: AtSignIcon,
  comment_added: MessageSquareIcon,
  review_requested: ClipboardCheckIcon,
  review_approved: CircleCheckIcon,
  review_revision_requested: RotateCcwIcon,
  review_rejected: CircleXIcon,
  due_tomorrow: CalendarClockIcon,
  due_today: AlarmClockIcon,
  task_status_changed: SquareArrowRightIcon,
  kpi_feedback: MessageSquareWarningIcon,
  team_digest: ClipboardListIcon,
  snooze_reminder: BellRingIcon,
};
