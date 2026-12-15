import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ListChecksIcon } from "lucide-react";

import type { Task } from "@/api/generated/model/task";
import { DueDate } from "@/shared/display/due-date";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskParent } from "@/shared/display/task-parent";
import { TaskStatusMark } from "@/shared/display/task-status";

export const TASK_CARD_MIN_H = "min-h-[7.5rem]";

export function MyTaskCard({
  task,
  heading: Heading = "h2",
}: {
  task: Task;
  heading?: "h2" | "h3";
}) {
  const { t } = useLingui();
  const done = task.checklist_done;
  const total = task.checklist_total;
  return (
    <article
      className={`relative grid min-w-0 content-start gap-2 rounded-xl border bg-card p-4 ${TASK_CARD_MIN_H} has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring`}
    >
      <div className="flex items-start justify-between gap-3">
        <Heading className="min-w-0 font-heading text-base font-semibold [overflow-wrap:anywhere]">
          <Link
            to="/tasks/$taskId"
            params={{ taskId: task.id }}
            className="outline-none after:absolute after:inset-0 after:rounded-xl hover:underline underline-offset-4"
          >
            {task.title}
          </Link>
        </Heading>
        <TaskStatusMark status={task.status} className="shrink-0" />
      </div>
      {task.assignees.length > 1 ? (
        <PicAvatars
          people={task.assignees}
          withName
          className="relative z-10 w-fit text-sm text-muted-foreground"
        />
      ) : null}
      {task.context.type === "standalone" ? null : (
        <TaskParent context={task.context} compact className="relative z-10 w-fit max-w-full" />
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <DueDate
          dueDate={task.due_date}
          closed={task.status === "done" || task.status === "rejected"}
        />
        {total > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <ListChecksIcon aria-hidden="true" className="size-3.5" />
            <span className="sr-only">{t`Checklist`} </span>
            <span className="font-numeric tabular-nums">
              <Trans>
                {done} of {total} done
              </Trans>
            </span>
          </span>
        ) : null}
      </div>
    </article>
  );
}
