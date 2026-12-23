import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import {
  CheckIcon,
  CircleDashedIcon,
  CircleDotDashedIcon,
  CircleDotIcon,
  EyeIcon,
  OctagonPauseIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";

import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { StatusBadge, type StatusTone } from "@/shared/display/status-badge";
import { cn } from "@/shared/lib/utils";

export const taskStatusLabels: Record<TaskStatus, MessageDescriptor> = {
  backlog: msg`Backlog`,
  todo: msg`To do`,
  in_progress: msg`In progress`,
  review: msg`In review`,
  blocked: msg`Blocked`,
  done: msg`Done`,
  rejected: msg`Rejected`,
};

const tones: Record<TaskStatus, StatusTone> = {
  backlog: "neutral",
  todo: "neutral",
  in_progress: "info",
  review: "info",
  blocked: "at_risk",
  done: "on_track",
  rejected: "danger",
};

const icons: Record<TaskStatus, LucideIcon> = {
  backlog: CircleDotDashedIcon,
  todo: CircleDashedIcon,
  in_progress: CircleDotIcon,
  review: EyeIcon,
  blocked: OctagonPauseIcon,
  done: CheckIcon,
  rejected: XIcon,
};

export const taskStatusIcons: Readonly<Record<TaskStatus, LucideIcon>> = icons;

export function TaskStatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  const { i18n } = useLingui();
  return (
    <StatusBadge tone={tones[status]} icon={icons[status]} {...(className ? { className } : {})}>
      {i18n._(taskStatusLabels[status])}
    </StatusBadge>
  );
}

export type TaskStatusDisplay = "badge" | "text" | "none";

const exceptionStatuses: ReadonlySet<TaskStatus> = new Set<TaskStatus>(["rejected"]);

export function taskStatusDisplay(status: TaskStatus): TaskStatusDisplay {
  if (exceptionStatuses.has(status)) return "badge";
  return status === "todo" ? "none" : "text";
}

export function TaskStatusMark({
  status,
  showTodo = false,
  className,
}: {
  status: TaskStatus;
  showTodo?: boolean;
  className?: string;
}) {
  const { i18n } = useLingui();
  const display = showTodo && status === "todo" ? "text" : taskStatusDisplay(status);
  if (display === "none") return null;
  if (display === "badge")
    return <TaskStatusBadge status={status} {...(className ? { className } : {})} />;
  return (
    <span className={cn("text-sm text-muted-foreground", className)}>
      {i18n._(taskStatusLabels[status])}
    </span>
  );
}
