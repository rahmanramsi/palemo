import { CircleAlertIcon, ListTreeIcon } from "lucide-react";

import type { Task } from "@/api/generated/model/task";
import { isLateOn } from "@/features/tasks/calendar/calendar-labels";
import { orderedPics } from "@/shared/display/pic-avatars";
import { taskStatusIcons } from "@/shared/display/task-status-icons";
import { initialsOf } from "@/shared/lib/initials";

const isMarked = (task: Task, today: string) =>
  isLateOn(task, today) ||
  task.status === "review" ||
  task.status === "blocked" ||
  task.parent_task_id !== null;

const markedStatuses: readonly string[] = ["review", "blocked", "done", "rejected"];

export function BarStatusIcon({ task, today }: { task: Task; today: string }) {
  if (isLateOn(task, today)) return <CircleAlertIcon className="cal-icon" aria-hidden="true" />;
  if (!markedStatuses.includes(task.status)) return null;
  const Icon = taskStatusIcons[task.status];
  return <Icon className="cal-icon" aria-hidden="true" />;
}

export function BarPics({ task }: { task: Task }) {
  const [first, ...others] = orderedPics(task.assignees);
  if (!first) return null;
  return (
    <span className="cal-pics" aria-hidden="true">
      <span className="cal-avatar">{initialsOf(first.name)}</span>
      {others.length > 0 ? <span>+{others.length}</span> : null}
    </span>
  );
}

const partOf = (task: Task) => task.context.project_name ?? task.context.kpi_name ?? null;

export function BarMarks({
  task,
  today,
  own,
  weekly,
}: {
  task: Task;
  today: string;
  own: boolean;
  weekly: boolean;
}) {
  const marked = isMarked(task, today);
  const icons = (
    <>
      <BarStatusIcon task={task} today={today} />
      {task.parent_task_id ? <ListTreeIcon className="cal-icon" aria-hidden="true" /> : null}
    </>
  );
  const pics = own ? null : <BarPics task={task} />;
  if (!weekly) {
    return (
      <>
        {icons}
        <span className="cal-title">{task.title}</span>
        {pics}
      </>
    );
  }
  const part = partOf(task);
  return (
    <span className="cal-text">
      <span className="cal-title">
        {icons}
        {task.title}
      </span>
      {marked || part || (!own && task.assignees.length > 0) ? (
        <span className="cal-meta">
          {marked ? <span className="cal-signs">{icons}</span> : null}
          {part ? <span className="cal-part">{part}</span> : null}
          {pics}
        </span>
      ) : null}
    </span>
  );
}
