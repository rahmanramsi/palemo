import { useLingui } from "@lingui/react";

import type { TaskPriority } from "@/api/generated/model/taskPriority";
import { taskPriorityLabels } from "@/shared/display/task-priority";
import { taskPriorityIcons } from "@/shared/display/task-priority-icons";
import { cn } from "@/shared/lib/utils";

export function BoardPriority({
  priority,
  className,
}: {
  priority: TaskPriority;
  className?: string;
}) {
  const { i18n } = useLingui();
  if (priority !== "high" && priority !== "urgent") return null;
  const Icon = taskPriorityIcons[priority];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-xs font-medium",
        priority === "urgent" ? "text-destructive" : "text-status-warning",
        className,
      )}
      data-board-priority={priority}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {i18n._(taskPriorityLabels[priority])}
    </span>
  );
}
