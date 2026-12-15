import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import {
  CheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  EyeIcon,
  RotateCcwIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";

import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { StatusBadge, type StatusTone } from "@/shared/display/status-badge";
import { cn } from "@/shared/lib/utils";

export const taskStatusLabels: Record<TaskStatus, MessageDescriptor> = {
  todo: msg`To do`,
  in_progress: msg`In progress`,
  review: msg`In review`,
  revision: msg`Needs revision`,
  done: msg`Done`,
  rejected: msg`Rejected`,
};

const tones: Record<TaskStatus, StatusTone> = {
  todo: "neutral",
  in_progress: "info",
  review: "info",
  revision: "at_risk",
  done: "on_track",
  rejected: "danger",
};

const icons: Record<TaskStatus, LucideIcon> = {
  todo: CircleDashedIcon,
  in_progress: CircleDotIcon,
  review: EyeIcon,
  revision: RotateCcwIcon,
  done: CheckIcon,
  rejected: XIcon,
};

export function TaskStatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  const { i18n } = useLingui();
  return (
    <StatusBadge tone={tones[status]} icon={icons[status]} {...(className ? { className } : {})}>
      {i18n._(taskStatusLabels[status])}
    </StatusBadge>
  );
}

export type TaskStatusDisplay = "badge" | "text" | "none";

const exceptionStatuses: ReadonlySet<TaskStatus> = new Set<TaskStatus>(["revision", "rejected"]);

export function taskStatusDisplay(status: TaskStatus): TaskStatusDisplay {
  if (exceptionStatuses.has(status)) return "badge";
  return status === "todo" ? "none" : "text";
}

export function TaskStatusMark({ status, className }: { status: TaskStatus; className?: string }) {
  const { i18n } = useLingui();
  const display = taskStatusDisplay(status);
  if (display === "none") return null;
  if (display === "badge")
    return <TaskStatusBadge status={status} {...(className ? { className } : {})} />;
  return (
    <span className={cn("text-sm text-muted-foreground", className)}>
      {i18n._(taskStatusLabels[status])}
    </span>
  );
}
