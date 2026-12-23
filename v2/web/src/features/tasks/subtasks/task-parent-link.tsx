import { Link } from "@tanstack/react-router";

import type { TaskParentRef } from "@/api/generated/model/taskParentRef";
import { keepOpenedFrom } from "@/features/tasks/opened-from";
import { TaskNumber } from "@/shared/display/task-number";

export function TaskParentLink({ parent }: { parent: TaskParentRef }) {
  return (
    <Link
      to="/tasks/$taskId"
      params={{ taskId: parent.id }}
      state={keepOpenedFrom}
      dir="auto"
      title={parent.title}
      className="inline-flex max-w-full min-w-0 items-center gap-1.5 underline-offset-4 hover:underline"
    >
      <TaskNumber value={parent.key} className="shrink-0" />
      <span className="min-w-0 truncate">{parent.title}</span>
    </Link>
  );
}
