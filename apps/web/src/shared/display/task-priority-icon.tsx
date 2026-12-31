import type { TaskPriority } from "@/api/generated/model/taskPriority";
import { taskPriorityIcons } from "@/shared/display/task-priority-icons";
import { cn } from "@/shared/lib/utils";

const colors: Record<TaskPriority, string> = {
  low: "text-muted-foreground!",
  normal: "text-muted-foreground!",
  high: "text-status-warning!",
  urgent: "text-destructive!",
};

export function TaskPriorityIcon({ priority }: { priority: TaskPriority }) {
  const Icon = taskPriorityIcons[priority];
  return (
    <Icon aria-hidden="true" className={cn("size-4 shrink-0 **:text-inherit!", colors[priority])} />
  );
}
