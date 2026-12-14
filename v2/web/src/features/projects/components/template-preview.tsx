// Preview of a template's tasks with the dates they will get: start_date + the template's day
// offsets (contract: "Task dates of projects created from the template are start_date + offsets").
// Display only: the server copies the tasks and computes the real dates when the project is created.
import { BookOpenIcon } from "lucide-react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { ProjectTemplateTask } from "@/api/generated/model/projectTemplateTask";
import { KnowledgeLink } from "@/features/knowledge";
import { useTemplate } from "@/features/projects/queries";
import { addDays } from "@/features/projects/schemas";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { useFormat } from "@/shared/lib/format";

function TaskDates({ task, startDate }: { task: ProjectTemplateTask; startDate: string }) {
  const { t } = useLingui();
  const format = useFormat();
  if (!startDate) {
    const from = task.offset_start_days;
    const to = task.offset_due_days;
    return (
      <span className="font-numeric tabular-nums">
        {from === to ? t`Day ${from}` : t`Day ${from} to ${to}`}
      </span>
    );
  }
  const start = addDays(startDate, task.offset_start_days);
  const due = addDays(startDate, task.offset_due_days);
  const dueText = format.date(due);
  const rangeText = format.dateRange(start, due);
  return (
    <span className="font-numeric tabular-nums">
      {start === due ? t`Due ${dueText}` : rangeText}
    </span>
  );
}

function ChecklistCount({ count }: { count: number }) {
  return <Plural value={count} one="# checklist item" other="# checklist items" />;
}

export function TemplatePreview({
  templateId,
  startDate,
  startDateSource = "form",
  limit,
  viewAll,
}: {
  templateId: string;
  /** `YYYY-MM-DD` or "" (then offsets are shown as "Day n"). */
  startDate: string;
  /** Where the start date is chosen: "form" (a date field on this screen) or "elsewhere". */
  startDateSource?: "form" | "elsewhere";
  /** Show the first `limit` tasks only (detail page, D-12); the read itself is capped at 100. */
  limit?: number | undefined;
  /** "View all tasks (n)" link, shown when `limit` hides tasks. */
  viewAll?: ((total: number) => ReactNode) | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const query = useTemplate(templateId);

  if (query.isPending) {
    return (
      <div className="grid gap-2">
        <SkeletonBlock className="h-5 w-48 rounded" />
        <SkeletonBlock className="h-40 rounded-xl" />
        <LoadingStatus />
      </div>
    );
  }
  if (!query.data)
    return (
      <ErrorState
        title={t`Template couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );

  const template = query.data;
  const count = template.tasks.length;
  const formattedCount = format.number(count);
  const shown =
    limit !== undefined && count > limit ? template.tasks.slice(0, limit) : template.tasks;
  return (
    <section aria-labelledby="template-preview-heading" className="grid gap-2">
      <h2 id="template-preview-heading" className="font-heading text-base font-semibold">
        {/* Noun heading with the count (W-4), not a predictive sentence. */}
        <Trans>
          Tasks <span className="font-numeric tabular-nums">({formattedCount})</span>
        </Trans>
      </h2>
      {template.description ? (
        <p className="max-w-[65ch] text-sm [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
          {template.description}
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {startDate
          ? t`Dated from the start date`
          : startDateSource === "form"
            ? t`Choose a start date to see the task dates`
            : t`Day 0 = project start date`}
      </p>
      {count === 0 ? (
        <p className="text-sm text-muted-foreground">{t`No tasks`}</p>
      ) : (
        <ol className="grid divide-y rounded-xl border">
          {shown.map((task, i) => (
            <li key={i} className="grid gap-1 p-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{task.title}</span>
                <TaskDates task={task} startDate={startDate} />
              </div>
              {task.checklist.length > 0 ? (
                <details className="text-muted-foreground">
                  <summary className="w-fit cursor-pointer rounded-lg">
                    <ChecklistCount count={task.checklist.length} />
                  </summary>
                  <ul className="mt-1 grid list-disc gap-0.5 ps-5">
                    {task.checklist.map((item, j) => (
                      <li key={j} className="[overflow-wrap:anywhere]">
                        {item}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              {task.knowledge.length > 0 ? (
                <ul aria-label={t`Knowledge`} className="flex flex-wrap gap-x-3 gap-y-1">
                  {task.knowledge.map((k) => (
                    <li key={k.id} className="flex min-w-0 items-center gap-1">
                      <BookOpenIcon
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-muted-foreground"
                      />
                      <KnowledgeLink item={k} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {shown.length < count && viewAll ? viewAll(count) : null}
    </section>
  );
}
