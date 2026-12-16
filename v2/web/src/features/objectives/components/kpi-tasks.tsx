import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Link, useLocation } from "@tanstack/react-router";
import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import { KPI_TASKS_PAGE_SIZE, useKpiTasks } from "@/features/objectives/queries";
import { KpiLink } from "@/shared/display/kpi-link";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { OverdueMark } from "@/shared/display/due-date";
import { TaskStatusMark } from "@/shared/display/task-status";
import { useFormat } from "@/shared/lib/format";
import { revealOnOpen } from "@/shared/lib/motion";
import { cn } from "@/shared/lib/utils";
import { PicCell } from "@/shared/display/pic-avatars";

const taskRowGrid =
  "grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto_10rem_8rem] sm:items-center sm:gap-4";

function TaskRowSkeleton() {
  return (
    <li className={taskRowGrid}>
      <SkeletonText width="14rem" />
      <span className="flex min-h-6 items-center">
        <SkeletonText width="7rem" className="h-5" />
      </span>
      <span className="flex min-h-6 items-center text-sm">
        <SkeletonText width="6rem" />
      </span>
      <span className="text-sm">
        <SkeletonText width="7rem" className="sm:ml-auto" />
      </span>
    </li>
  );
}

function TaskRow({ task }: { task: Task }) {
  const { t } = useLingui();
  const format = useFormat();
  const due = task.due_date ? format.date(task.due_date) : null;
  return (
    <li className={taskRowGrid}>
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline"
      >
        {task.title}
      </Link>
      <span className="flex flex-wrap items-center gap-1.5 max-sm:empty:hidden">
        <TaskStatusMark status={task.status} />
        <OverdueMark
          dueDate={task.due_date}
          closed={task.status === "done" || task.status === "rejected"}
        />
      </span>
      <PicCell people={task.assignees} className="text-sm text-muted-foreground" />
      <span className="font-numeric text-sm tabular-nums text-muted-foreground sm:text-right">
        {due ? t`Due ${due}` : t`No due date`}
      </span>
    </li>
  );
}

export function TaskList({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const query = useKpiTasks(kpi.id, true);
  if (query.isPending)
    return kpi.tasks_total === 0 ? (
      <p className="py-2 text-sm">
        <SkeletonText width="6rem" />
        <LoadingStatus />
      </p>
    ) : (
      <>
        <ul className="divide-y" aria-hidden="true">
          {Array.from({ length: Math.min(kpi.tasks_total, KPI_TASKS_PAGE_SIZE) }, (_, i) => (
            <TaskRowSkeleton key={i} />
          ))}
        </ul>
        <LoadingStatus />
      </>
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
  const linked = useLocation({ select: (l) => l.hash === `kpi-${kpi.id}` });
  const [open, setOpen] = useState(linked);
  const [toggled, setToggled] = useState(false);
  const panelId = useId();
  const name = kpi.name;
  const done = kpi.tasks_done;
  const total = kpi.tasks_total;
  return (
    <li id={`kpi-${kpi.id}`} className="min-w-0 scroll-mt-20 rounded-xl border bg-card">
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
            onClick={() => {
              setOpen((v) => !v);
              setToggled(true);
            }}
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
        <div id={panelId} className={cn("border-t px-4 pb-3", toggled && revealOnOpen)}>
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
  footer?: ReactNode;
}) {
  const linked = useLocation({
    select: (l) => kpis.some((kpi) => l.hash === `kpi-${kpi.id}`),
  });
  const [open, setOpen] = useState(linked);
  const [toggled, setToggled] = useState(false);
  const [wasLinked, setWasLinked] = useState(linked);
  if (linked !== wasLinked) {
    setWasLinked(linked);
    if (linked) setOpen(true);
  }
  const panelId = useId();
  const total = kpis.reduce((sum, kpi) => sum + kpi.tasks_total, 0);
  return (
    <section
      aria-labelledby="kpi-tasks-heading"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
    >
      <h2 id="kpi-tasks-heading" className="font-heading text-lg font-semibold">
        <Button
          type="button"
          variant="ghost"
          className="-ms-3 h-auto min-h-9 px-3 text-lg font-semibold pointer-coarse:min-h-11"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            setOpen((v) => !v);
            setToggled(true);
          }}
        >
          <ChevronDownIcon
            aria-hidden="true"
            data-icon="inline-start"
            className={cn(
              "transition-transform motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
          <Trans>
            Tasks by KPI{" "}
            <span className="font-numeric text-muted-foreground tabular-nums">({total})</span>
          </Trans>
        </Button>
      </h2>
      {open ? (
        <div
          id={panelId}
          className={cn("grid grid-cols-[minmax(0,1fr)] gap-2", toggled && revealOnOpen)}
        >
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {kpis.map((kpi) => (
              <KpiTaskPanel key={kpi.id} kpi={kpi} canAdd={canAdd} onAddTask={onAddTask} />
            ))}
          </ul>
          {footer}
        </div>
      ) : null}
    </section>
  );
}
