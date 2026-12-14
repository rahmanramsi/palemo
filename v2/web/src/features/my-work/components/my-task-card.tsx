import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ListChecksIcon } from "lucide-react";

import type { Task } from "@/api/generated/model/task";
import { DueDate } from "@/shared/display/due-date";
import { TaskParent } from "@/shared/display/task-parent";
import { TaskStatusBadge } from "@/shared/display/task-status";

/** Fixed minimum height so skeleton cards reserve the same space (no layout shift). */
export const TASK_CARD_MIN_H = "min-h-[7.5rem]";

/**
 * One task (UX §7.1): title (link to detail), parent, due date (absolute + context, overdue marked
 * with icon and text), status and checklist count.
 */
export function MyTaskCard({ task }: { task: Task }) {
  const { t } = useLingui();
  const done = task.checklist_done;
  const total = task.checklist_total;
  return (
    <article
      className={`relative grid min-w-0 content-start gap-2 rounded-xl border bg-card p-4 ${TASK_CARD_MIN_H} has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring`}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 font-heading text-base font-semibold [overflow-wrap:anywhere]">
          <Link
            to="/tasks/$taskId"
            params={{ taskId: task.id }}
            className="outline-none after:absolute after:inset-0 after:rounded-xl hover:underline underline-offset-4"
          >
            {task.title}
          </Link>
        </h2>
        <TaskStatusBadge status={task.status} />
      </div>
      {/* Parent links sit above the card-wide title link. */}
      {/* w-fit keeps the card link clickable beside the parent; max-w-full lets a long name truncate
          inside the card instead of widening it (F-r3-055). */}
      <TaskParent context={task.context} compact className="relative z-10 w-fit max-w-full" />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <DueDate dueDate={task.due_date} />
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
