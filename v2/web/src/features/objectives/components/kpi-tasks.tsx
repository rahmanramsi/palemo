// Tasks under each KPI (Q9: objective tasks always sit under a KPI). One collapsible panel per KPI;
// a KPI's tasks are requested only when its panel is opened (no request per KPI up front).
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Link, useLocation } from "@tanstack/react-router";
import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import { useKpiTasks } from "@/features/objectives/queries";
import { KpiLink } from "@/shared/display/kpi-link";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { TaskStatusBadge } from "@/shared/display/task-status";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

function TaskRow({ task }: { task: Task }) {
  const { t } = useLingui();
  const format = useFormat();
  const due = task.due_date ? format.date(task.due_date) : null;
  return (
    <li className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto_10rem_8rem] sm:items-center sm:gap-4">
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline"
      >
        {task.title}
      </Link>
      <TaskStatusBadge status={task.status} className="w-fit" />
      <span className="truncate text-sm text-muted-foreground">
        {task.assignee?.name ?? t`Unassigned`}
      </span>
      <span className="font-numeric text-sm tabular-nums text-muted-foreground sm:text-right">
        {due ? t`Due ${due}` : t`No due date`}
      </span>
    </li>
  );
}

/** The tasks under one KPI (pages of 10, "Load more tasks"); also KPI detail's task section. */
export function TaskList({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const query = useKpiTasks(kpi.id, true);
  if (query.isPending)
    return (
      <div className="grid gap-2 py-2">
        <SkeletonBlock className="h-8 rounded-lg" />
        <SkeletonBlock className="h-8 rounded-lg" />
        <LoadingStatus />
      </div>
    );
  if (query.isError && !query.data)
    return (
      <ErrorState
        title={t`Tasks couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  const tasks = flattenPages(query.data);
  if (tasks.length === 0)
    return <p className="py-2 text-sm text-muted-foreground">{t`No tasks yet`}</p>;
  return (
    <>
      <ul className="divide-y">
        {tasks.map((task) => (
          <TaskRow key={task.id} task={task} />
        ))}
      </ul>
      <LoadMoreButton
        hasNextPage={query.hasNextPage}
        isFetchingNextPage={query.isFetchingNextPage}
        fetchNextPage={query.fetchNextPage}
      >
        {t`Load more tasks`}
      </LoadMoreButton>
    </>
  );
}

function KpiTaskPanel({
  kpi,
  canAdd,
  onAddTask,
}: {
  kpi: Kpi;
  canAdd: boolean;
  onAddTask: (kpi: Kpi) => void;
}) {
  const { t } = useLingui();
  // Task parent links point here as `/objectives/<id>#kpi-<kpi id>`: open that KPI's tasks.
  const linked = useLocation({ select: (l) => l.hash === `kpi-${kpi.id}` });
  const [open, setOpen] = useState(linked);
  const panelId = useId();
  const name = kpi.name;
  const done = kpi.tasks_done;
  const total = kpi.tasks_total;
  return (
    <li id={`kpi-${kpi.id}`} className="min-w-0 scroll-mt-20 rounded-xl border bg-card">
      {/* The name (a link to KPI detail) keeps the full row width on phones; the toggle with the
          task count sits under it and "Create task" wraps below (F-r3-045: no part-word wrapping
          in a squeezed column). */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2">
        <div className="grid min-w-0 flex-1 basis-full gap-0.5 sm:basis-0">
          <KpiLink
            kpiId={kpi.id}
            className="ms-2 w-fit max-w-full min-w-0 font-medium [overflow-wrap:anywhere]"
          >
            {kpi.name}
          </KpiLink>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-auto min-h-8 w-fit justify-start px-2 py-1 text-left font-normal whitespace-normal text-muted-foreground pointer-coarse:min-h-11"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
          >
            <ChevronDownIcon
              aria-hidden="true"
              data-icon="inline-start"
              className={cn(
                "shrink-0 transition-transform motion-reduce:transition-none",
                open && "rotate-180",
              )}
            />
            <span className="sr-only">{`${name}: `}</span>
            <span className="font-numeric text-sm tabular-nums">
              {/* No "0 of 0 tasks done" for a KPI without tasks (W-11, F-r5-039). */}
              {total === 0 ? (
                t`No tasks`
              ) : (
                <Trans>
                  {done} of <Plural value={total} one="# task" other="# tasks" /> done
                </Trans>
              )}
            </span>
          </Button>
        </div>
        {canAdd ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ms-8 pointer-coarse:h-11 sm:ms-0"
            aria-label={t`Create task under ${name}`}
            onClick={() => onAddTask(kpi)}
          >
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {t`Create task`}
          </Button>
        ) : null}
      </div>
      {open ? (
        <div id={panelId} className="border-t px-4 pb-3">
          <TaskList kpi={kpi} />
        </div>
      ) : null}
    </li>
  );
}

export function KpiTasks({
  kpis,
  canAdd,
  onAddTask,
  footer,
}: {
  kpis: readonly Kpi[];
  canAdd: boolean;
  onAddTask: (kpi: Kpi) => void;
  /** "View all (n)" while the page shows the first KPIs only (D-12). */
  footer?: ReactNode;
}) {
  return (
    <section
      aria-labelledby="kpi-tasks-heading"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
    >
      <h2 id="kpi-tasks-heading" className="font-heading text-lg font-semibold">
        <Trans>Tasks by KPI</Trans>
      </h2>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {kpis.map((kpi) => (
          <KpiTaskPanel key={kpi.id} kpi={kpi} canAdd={canAdd} onAddTask={onAddTask} />
        ))}
      </ul>
      {footer}
    </section>
  );
}
